import { SpanStatusCode, TraceFlags, trace } from '@opentelemetry/api';
import { createHash } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { forbidden } from 'next/navigation';
import { after } from 'next/server';
import { cache } from 'react';

import { SESSION_ID } from '@/app/(app)/shared/lib/constants';
import { getAppConfigWithoutHost } from '@/app/(app)/shared/utils/appConfig';
import { setRequestBotVerdict } from '@/lib/analytics-context/bot-verdict';
import {
  botVerdictOf,
  type BotVerdictHeader,
} from '@/lib/analytics-context/context';
import {
  ARCJET_SIGNALS_COOKIE,
  E2E_BYPASS_HEADER,
  type ArcjetLog,
  type ArcjetProtectResult,
  type ArcjetRoute,
  type BuiltArcjetRequest,
  type RequestFeatures,
  VISITOR_CHARACTERISTIC,
  arcjetProtect,
  buildArcjetRequest,
  buildDecisionRecord,
  clientClassOf,
  decisionLogState,
  decisionSpanAttributes,
  humanHintOf,
  ruleKeysOf,
  isArcjetDeniedResult,
  isE2eBypassValue,
  isEnforcedHost,
  localeOfPath,
  requestFeatures,
  resolveArcjetClientIp,
  routeOfPath,
  signalCountOf,
} from '@/lib/arcjet';
import {
  type BotVerdict,
  DEFAULT_BOT_VERDICT,
  botVerdictFor,
} from '@/lib/bot-policy';
import { getTenantById } from '@/lib/cms/tenants';
import { recordArcjetTraffic } from '@/lib/crawler-traffic';
import { createLogger } from '@/lib/logger';
import {
  arcjetSpanAttributes,
  isArcjetErrorConclusion,
  recordArcjetDecision,
  recordArcjetRequestSignals,
  recordArcjetRuleResults,
  recordArcjetBotIdentity,
  recordPrintRequest,
} from '@/lib/telemetry/arcjet';
import { emitArcjetDecision } from '@/lib/telemetry/arcjet-decision-log';
import { norseDeployment } from '@/lib/telemetry/deployment';

const logger = createLogger('arcjet');

/**
 * Pino, for the few events that still go there (MBOA `arcjet_no_client_ip`
 * at debug, crawler-traffic push failures at warn). Decisions never do: they
 * are `arcjet_decision` OTel records.
 */
const log: ArcjetLog = (level, event, data) => {
  logger[level]({ event, ...data });
};

/** Per process: burst state per host, and the decision-log policy. */
const { burst: burstDetector, sampler: decisionSampler } = decisionLogState();

/** Everything one decision needs, read eagerly so it works in `after()`. */
interface PreparedRequest {
  built: BuiltArcjetRequest;
  features: RequestFeatures;
  route: ArcjetRoute;
  tenantId: string;
  /** Hashed session id (or client IP): the per-visitor rate-limit key. */
  visitor: string;
  /** The tenant's bot policy (docs/bot-policy.md). */
  botVerdict: (bot: string) => BotVerdict;
}

const sha12 = (value: string) =>
  createHash('sha256').update(value).digest('hex').slice(0, 12);

/**
 * The tenant of this request, from the same app-config resolution the pages
 * use (host → resource directory → tenant). Never from the client. '' when
 * it can't be resolved.
 */
export const requestTenantId = cache(async (locale: string) => {
  try {
    const { tenantId } = await getAppConfigWithoutHost(locale || 'en');
    return tenantId && tenantId !== 'unknown' ? tenantId : '';
  } catch {
    return '';
  }
});

/**
 * The tenant's bot policy (`tenants.seo.botPolicy`), from the cached tenant
 * document. Unknown tenant or a failed lookup: the Default policy.
 */
const tenantBotVerdict = cache(
  async (tenantId: string): Promise<(bot: string) => BotVerdict> => {
    if (!tenantId) return DEFAULT_BOT_VERDICT;
    try {
      const tenant = await getTenantById(tenantId);
      return botVerdictFor(tenant?.seo?.botPolicy);
    } catch {
      return DEFAULT_BOT_VERDICT;
    }
  },
);

/**
 * The request as Arcjet should see it, once per request, path and route:
 * real path and method, client headers only, only the `aj_signals` cookie
 * (see `buildArcjetRequest`).
 */
const prepare = cache(
  async (
    path: string,
    route: ArcjetRoute,
    defaultMethod: string,
  ): Promise<PreparedRequest> => {
    const [headerList, cookieList] = await Promise.all([headers(), cookies()]);
    const session = cookieList.get(SESSION_ID)?.value;
    const built = buildArcjetRequest({
      headers: headerList,
      ajSignals: cookieList.get(ARCJET_SIGNALS_COOKIE)?.value,
      path,
      defaultMethod,
      hasSessionCookie: Boolean(session),
    });
    const tenantId = await requestTenantId(localeOfPath(built.context.path));
    const botVerdict = await tenantBotVerdict(tenantId);

    // Only an ID the client sent: on a first request the proxy has already
    // put a new one into the cookies (docs/session-id.md), and keying on it
    // would give a cookieless client a fresh rate-limit key every time.
    const clientSession =
      built.context.clientReturning === false ? undefined : session;
    const visitor = clientSession
      ? `s:${sha12(clientSession)}`
      : `i:${sha12(resolveArcjetClientIp(built.request) || 'none')}`;
    return {
      built,
      features: requestFeatures(headerList, built.context),
      route,
      tenantId,
      visitor,
      botVerdict,
    };
  },
);

/**
 * Our e2e suite on an enforced host (`ARCJET_E2E_BYPASS_TOKEN`, see
 * `e2e-bypass.ts`): Arcjet is skipped entirely, so the run neither costs
 * decisions nor shows up in the crawler analytics. Marked on the request's
 * span so a bypassed render can still be found in traces.
 */
export const isE2eBypassed = cache(async (): Promise<boolean> => {
  const bypassed = isE2eBypassValue((await headers()).get(E2E_BYPASS_HEADER));
  if (bypassed) trace.getActiveSpan()?.setAttribute('arcjet.bypass', 'e2e');
  return bypassed;
});

const tracer = trace.getTracer('norse-app');

interface DecisionExtras {
  idsRequested?: number;
  idsUnique?: number;
}

/**
 * The Arcjet SDK calls its API over a `node:http2` Connect RPC session, not
 * the global `fetch` that @vercel/otel instruments, so the call needs a
 * manual span to show up in traces (see docs/observability.md). The
 * `arcjet_decision` record is emitted inside this span, so it carries the
 * span's `trace_id`/`span_id`/`flags`.
 */
function tracedProtect(
  prepared: PreparedRequest,
  afterResponse: boolean,
  extras: DecisionExtras = {},
) {
  return tracer.startActiveSpan('arcjet.protect', async (span) => {
    const { built, features, route, tenantId } = prepared;
    const { context } = built;
    const enforced = !afterResponse;
    span.setAttributes({
      'url.path': context.path,
      'arcjet.enforced': enforced,
    });
    try {
      const burst = burstDetector.record(context.host);
      const spanContext = span.spanContext();
      const traceSampled =
        (spanContext.traceFlags & TraceFlags.SAMPLED) === TraceFlags.SAMPLED;

      const result = await arcjetProtect(built.request, context.path, log, {
        route,
        context,
        correlationId: trace.isSpanContextValid(spanContext)
          ? spanContext.traceId
          : undefined,
        // Never personal data: Arcjet stores metadata unredacted.
        metadata: {
          ...(tenantId && { tenant_id: tenantId }),
          route,
          deployment: norseDeployment(),
          client_signature: features.signature,
        },
        botVerdict: prepared.botVerdict,
        characteristics:
          route === 'print'
            ? { [VISITOR_CHARACTERISTIC]: prepared.visitor }
            : undefined,
      });

      span.setAttribute('arcjet.conclusion', result.conclusion);
      span.setAttributes(
        arcjetSpanAttributes({
          conclusion: result.conclusion,
          decisionId: result.decisionId,
          timing: result.timing,
        }),
      );
      span.setAttributes(
        decisionSpanAttributes({
          result,
          route,
          tenantId,
          context,
          features,
          burst,
        }),
      );
      // A decision the API never answered (timeout/transport error) is a
      // failed span even though the page fails open.
      if (isArcjetErrorConclusion(result.conclusion)) {
        span.setStatus({ code: SpanStatusCode.ERROR });
      }
      // One sample per decision, enforced or observe-only.
      recordArcjetDecision(result.conclusion, enforced, {
        reasonType: result.reasonType,
        route,
        host: context.host,
        ajSignalsPresent: context.ajSignalsPresent,
        clientClass: clientClassOf(result),
        signalCount: signalCountOf(features.signals),
      });
      recordArcjetRequestSignals(features.signals, {
        host: context.host,
        route,
        served: !result.denied,
      });
      recordArcjetRuleResults(result.ruleResults ?? [], {
        conclusion: result.conclusion,
        enforced,
        host: context.host,
        humanHint: humanHintOf({
          ajSignalsPresent: context.ajSignalsPresent,
          clientReturning: context.clientReturning,
          secFetchSite: built.request.headers.get('sec-fetch-site'),
        }),
      });
      if (result.botIdentity) {
        recordArcjetBotIdentity({
          kind: result.botIdentity.kind,
          evidence: result.botIdentity.evidence,
          conclusion: result.conclusion,
          enforced,
          host: context.host,
          route,
          ajSignalsPresent: context.ajSignalsPresent,
        });
      }
      if (route === 'print') {
        recordPrintRequest(context.host, result.conclusion, enforced);
      }

      logDecision(prepared, result, enforced, burst, traceSampled, extras);
      return result;
    } catch (error) {
      span.recordException(error as Error);
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });
}

/** Emits the `arcjet_decision` record when the sampling policy says so. */
function logDecision(
  prepared: PreparedRequest,
  result: ArcjetProtectResult,
  enforced: boolean,
  burst: boolean,
  traceSampled: boolean,
  extras: DecisionExtras,
) {
  try {
    const { built, features, route, tenantId } = prepared;
    const sampling = decisionSampler.decide({
      conclusion: result.conclusion,
      route,
      host: built.context.host,
      traceSampled,
      burst,
      reasonType: result.reasonType,
      deniedBots: isArcjetDeniedResult(result) ? result.deniedBots : undefined,
      ruleKeys: ruleKeysOf(result, route),
    });
    if (!sampling.log) return;
    emitArcjetDecision(
      buildDecisionRecord({
        result,
        enforced,
        route,
        tenantId,
        context: built.context,
        features,
        request: built.request,
        burst,
        sampledOutSinceLast: sampling.sampledOutSinceLast,
        ...extras,
      }),
    );
  } catch {
    // Telemetry must never break a request (plan rule 7).
  }
}

/**
 * One Arcjet decision, also counted per crawler for the analytics widgets:
 * denials (blocked, rate-limited, or logged on an observe-only host) and
 * allowed crawlers (`recordArcjetTraffic` ignores the rest). While the
 * response is still pending the count is deferred to `after()` so it never
 * delays it; `afterResponse` means we already run there and count directly.
 */
async function decideAndCount(
  prepared: PreparedRequest,
  afterResponse: boolean,
  extras?: DecisionExtras,
) {
  const result = await tracedProtect(prepared, afterResponse, extras);
  // Only a decision awaited before the page renders can go on its Norse-API calls (ISS-2922).
  if (!afterResponse) setRequestBotVerdict(botVerdictOf(result));
  if (isArcjetDeniedResult(result) || result.allowedBots?.length) {
    const host = prepared.built.context.host;
    const count = () =>
      recordArcjetTraffic(
        host,
        result,
        log,
        prepared.built.request.headers.get('user-agent'),
      );
    if (afterResponse) await count();
    else after(count);
  }
  return result;
}

/**
 * Enforced hosts: one Arcjet decision per request and path, awaited before
 * the page renders. React `cache` is scoped to the request, so the page and
 * its `generateMetadata` share the decision: one Decide call, one record,
 * one crawler-traffic count.
 */
const decide = cache(async (pathName: string, method: string) =>
  decideAndCount(await prepare(pathName, routeOfPath(pathName), method), false),
);

/**
 * Observe-only hosts: the decision cannot change the response, so it runs
 * in `after()` and never delays the page. `cache` schedules it once per
 * request although the page and `generateMetadata` both call `protectPage`.
 * `arcjet.protect` stays a child of the request's render span there too
 * (`after()` keeps the active context); don't change how it is propagated.
 */
const observe = cache(async (pathName: string, method: string) => {
  const prepared = await prepare(pathName, routeOfPath(pathName), method);
  after(() => decideAndCount(prepared, true));
});

/**
 * Bot protection for a page that serves directory data. Await it at the top
 * of the page component AND of its `generateMetadata` when that fetches
 * directory data, before any data fetch and before anything streams:
 * `forbidden()` only answers a real 403 when it is thrown before the
 * response starts. Pass the same `pathName` in both so they share one
 * decision.
 *
 * Only an enforced host (`ARCJET_ENFORCED_HOSTS`) waits for the decision:
 * on a denial this throws `forbidden()`, and `forbidden.tsx` renders the
 * branded page. On every other host the decision runs after the response,
 * so Arcjet adds no latency where a denial would only be logged. Either way
 * it fails open on a missing key or an Arcjet error.
 *
 * @param pathName  Path only, e.g. `/en/search`. Never the query string.
 */
export async function protectPage(pathName: string): Promise<void> {
  if (await isDenied(pathName)) forbidden();
}

/**
 * Bot protection for a route handler that serves directory data: whether to
 * answer 403. Same decision and enforcement as `protectPage`, which a route
 * handler can't use, as `forbidden()` only works while rendering a page.
 *
 * @param pathName  Path only, e.g. `/api/search-pins`. Never the query string.
 */
export async function isRouteDenied(
  pathName: string,
  method: 'GET' | 'POST' = 'GET',
): Promise<boolean> {
  return isDenied(pathName, method);
}

/**
 * `isRouteDenied` with the verdict for `x-bot-verdict`, undefined where `requestBotVerdict` is. A route
 * handler must pass the verdict on itself: React `cache`, behind `requestBotVerdict`, keeps nothing there.
 */
export async function routeBotDecision(
  pathName: string,
  method: 'GET' | 'POST' = 'GET',
): Promise<{ denied: boolean; verdict?: BotVerdictHeader }> {
  const result = await awaitedDecision(pathName, method);
  return result
    ? { denied: result.denied, verdict: botVerdictOf(result) }
    : { denied: false };
}

async function isDenied(pathName: string, method = 'GET'): Promise<boolean> {
  return (await awaitedDecision(pathName, method))?.denied ?? false;
}

/** The decision on an enforced host; null where none is waited for. */
async function awaitedDecision(pathName: string, method: string) {
  if (await isE2eBypassed()) return null;
  const { built } = await prepare(pathName, routeOfPath(pathName), method);
  if (!isEnforcedHost(built.request)) {
    await observe(pathName, method);
    return null;
  }
  return decide(pathName, method);
}

export interface ProtectActionInput {
  route: Extract<ArcjetRoute, 'print' | 'resource' | 'ai'>;
  /** Path only, e.g. `/en/search` (the page the action is posted to). */
  path: string;
  idsRequested?: number;
  idsUnique?: number;
}

export interface ProtectActionResult {
  denied: boolean;
  /** The tenant resolved on the server from the request host. */
  tenantId: string;
}

/**
 * Bot protection for a server action. Same rules as pages plus the route's
 * own (`routeRules`), with method `POST`. Every call gets an
 * `arcjet_decision` record (print is never sampled out).
 *
 * On an enforced host the decision is awaited and `denied` tells the action
 * to return an error result (never throw). On an observe-only host it runs
 * in `after()`. The tenant is resolved on the server and returned, so the
 * action never trusts the client's tenant.
 */
export async function protectAction(
  input: ProtectActionInput,
): Promise<ProtectActionResult> {
  const prepared = await prepare(input.path, input.route, 'POST');
  const extras = {
    idsRequested: input.idsRequested,
    idsUnique: input.idsUnique,
  };

  // The action's own server span, so print and favorites `/resource/batch`
  // calls can be told apart per tenant.
  trace.getActiveSpan()?.setAttributes({
    'arcjet.route': input.route,
    ...(prepared.tenantId && { 'arcjet.tenant_id': prepared.tenantId }),
  });

  if (await isE2eBypassed()) {
    return { denied: false, tenantId: prepared.tenantId };
  }
  if (!isEnforcedHost(prepared.built.request)) {
    after(() => decideAndCount(prepared, true, extras));
    return { denied: false, tenantId: prepared.tenantId };
  }
  const result = await decideAndCount(prepared, false, extras);
  return { denied: result.denied, tenantId: prepared.tenantId };
}
