import arcjet, {
  type ArcjetBotReason,
  type ArcjetDecision,
  type ArcjetNextRequest,
  createRemoteClient,
} from '@arcjet/next';
import { performance } from 'node:perf_hooks';

import { createLogger } from '@/lib/logger';
import { emitArcjetSdkLog } from '@/lib/telemetry/arcjet-decision-log';

import {
  type Outcome,
  recordDependency,
  toOperation,
} from '@/lib/telemetry/dependency';

import {
  ARCJET_PROXIES,
  internalIpSrc,
  isMboaWithoutClientIp,
} from './client-ip';
import {
  ARCJET_ENFORCEMENT,
  type ArcjetEnforcement,
  isEnforcedHost,
} from './enforcement';
import {
  createMinuteSampler,
  maskIp,
  maskIpList,
  redactHeaders,
} from './redact';
import type { BotVerdict } from '@/lib/bot-policy';

import {
  applyBotPolicy,
  type BotPolicyOutcome,
  isPolicyDenied,
} from './bot-policy';
import type { ArcjetRequestContext } from './request';
import {
  CODE_RULE_MODES,
  type CodeRuleName,
  type RuleMode,
  type RuleResult,
  arcjetRuleResults,
  codeRuleResults,
  isCodeRuleDenial,
} from './rule-results';
import { buildArcjetRules, routeRules } from './rules';
import { createArcjetSdkLogger } from './sdk-log';
import type { ArcjetLog, ArcjetRequestLike } from './types';

/**
 * Arcjet bot protection, called per page from the routes that serve
 * directory data (see `protectPage` in `src/lib/arcjet-page.ts`), not from
 * middleware: Arcjet recommends route-level calls, and a middleware call
 * would also run on every RSC navigation and prefetch. This module has no
 * Next.js runtime imports so it can be unit-tested; logging goes through
 * the `ArcjetLog` callback the caller supplies. See docs/bot-protection.md.
 *
 * - `rules.ts`: the allow list and rules (ISS-2305, ISS-1744).
 * - `enforcement.ts`: which hosts get a 403 (ISS-1728).
 * - `client-ip.ts`: proxies and MBOA internal traffic (ISS-1734).
 * - `redact.ts`: what may be logged.
 *
 * - `request.ts`: the request Arcjet receives (path, method, client headers).
 * - `features.ts` / `decision-sampling.ts`: the `arcjet_decision` record.
 *
 * Every decision outcome goes to the `arcjet_decision` OTel log record
 * (`src/lib/arcjet-page.ts`), never through pino. Only `arcjet_no_client_ip`
 * (MBOA) still logs masked headers through pino, at debug.
 */

export * from './bot-policy';
export * from './client-ip';
export * from './decision-record';
export * from './decision-sampling';
export * from './e2e-bypass';
export * from './enforcement';
export * from './features';
export * from './redact';
export * from './request';
export * from './rule-results';
export * from './rules';
export * from './signals';
export * from './sdk-log';
export type * from './types';

/**
 * Max `arcjet_no_client_ip` events carrying redacted headers per minute per
 * process. Measured 2026-10-16: ~70/min (~100k/day) on the MBOA app, so the
 * header-bearing event is sampled and the rest log without headers.
 */
export const FINGERPRINT_HEADER_LOG_MAX_PER_MINUTE = 5;

/** Wall-clock duration and event-loop utilization of an Arcjet decision. */
export interface ArcjetTiming {
  durationMs: number;
  eventLoopUtilization: number;
}

/** Details every decision carries, whatever its conclusion. */
export interface ArcjetDecisionDetails {
  /** `decision.id`; absent when no decision came back (SKIPPED/THREW). */
  decisionId?: string;
  timing?: ArcjetTiming;
  /** `decision.reason.type` ('BOT', 'FILTER', 'ERROR', ...), or a local cause. */
  reasonType?: string;
  /**
   * Bots the bot rules identified and allowed (e.g. `GOOGLE_CRAWLER`,
   * `ARCJET_SIGNALS`); absent when none. Also feeds the per-crawler counts.
   */
  allowedBots?: string[];
  botVerified?: boolean;
  botSpoofed?: boolean;
  /**
   * The primary bot identity Arcjet Cloud reported (`reason.identity`, SDK
   * 1.16+): who sent the request, not whether it was allowed. Absent when no
   * bot was detected or the decision was computed locally. Kind
   * `AUTOMATION` with evidence `FINGERPRINT` is the Advanced Signals verdict
   * (the browser checks failed), reported even while `ARCJET_SIGNALS` is
   * allowed.
   */
  botIdentity?: ArcjetBotIdentitySummary;
  /** Seconds Arcjet may cache this decision. */
  ttl?: number;
  /** Rules that matched, were undetermined or failed (`rule-results.ts`). */
  ruleResults?: RuleResult[];
  /** The client IP's details from the Decide API; absent without them. */
  ip?: ArcjetIpSummary;
  /** Error type/message when the decision failed (ERROR/THREW). */
  errorType?: string;
  errorMessage?: string;
}

/** Arcjet's bot identity, as on `ArcjetBotReason.identity`. */
export type ArcjetBotIdentitySummary = NonNullable<ArcjetBotReason['identity']>;

/** `evidence` from weakest to strongest (Arcjet's order). */
const EVIDENCE_STRENGTH: Record<ArcjetBotIdentitySummary['evidence'], number> =
  {
    UNVERIFIED: 0,
    FINGERPRINT: 1,
    IP: 2,
    SIGNATURE: 3,
  };

/** IP reputation from the Decide API. Never the IP itself. */
export interface ArcjetIpSummary {
  hosting: boolean;
  vpn: boolean;
  proxy: boolean;
  relay: boolean;
  tor: boolean;
  asnName?: string;
  country?: string;
}

export type ArcjetProtectResult =
  | (ArcjetDecisionDetails & {
      denied: false;
      /**
       * `SKIPPED` = no ARCJET_KEY; `THREW` = SDK threw (failed open);
       * `NO_CLIENT_IP` = MBOA via the mn.gov proxy with no client address at
       * all (not even an internal one); deliberately allowed.
       */
      conclusion:
        'ALLOW' | 'CHALLENGE' | 'ERROR' | 'SKIPPED' | 'THREW' | 'NO_CLIENT_IP';
    })
  | (ArcjetDecisionDetails & {
      /** Denied by Arcjet but the host is not enforced (see ARCJET_ENFORCEMENT). */
      denied: false;
      conclusion: 'DENIED_NOT_ENFORCED';
      deniedBots: string[];
      /** `decision.reason.type`: 'BOT' | 'FILTER' | ... (ISS-2366). */
      reasonType: string;
    })
  | (ArcjetDecisionDetails & {
      denied: true;
      conclusion: 'DENY';
      deniedBots: string[];
      reasonType: string;
    });

/** The denied shapes of `ArcjetProtectResult`. */
export type ArcjetDeniedResult = Extract<
  ArcjetProtectResult,
  { conclusion: 'DENY' | 'DENIED_NOT_ENFORCED' }
>;

/** True for both an enforced DENY and an observe-only DENIED_NOT_ENFORCED. */
export function isArcjetDeniedResult(
  result: ArcjetProtectResult,
): result is ArcjetDeniedResult {
  return (
    result.conclusion === 'DENY' || result.conclusion === 'DENIED_NOT_ENFORCED'
  );
}

/**
 * Options for one `protect()` call. `correlationId` and `metadata` do not
 * affect the decision; `characteristics` are custom rate-limit keys (e.g.
 * `norse_visitor`). Never put personal data in `metadata`.
 */
export interface ArcjetCallOptions {
  /** Picks the per-route rules (`routeRules`). */
  route?: string;
  /** What the code rules read beside the decision (`codeRuleResults`). */
  context?: Pick<
    ArcjetRequestContext,
    'method' | 'queryKeys' | 'clientReturning'
  >;
  correlationId?: string;
  metadata?: Record<string, string>;
  characteristics?: Record<string, string>;
  /**
   * The tenant's bot policy (`botVerdictFor`); the Default policy when
   * absent. Decides which identified bots are denied (docs/bot-policy.md).
   */
  botVerdict?: (bot: string) => BotVerdict;
}

export interface ArcjetClientLike {
  protect(
    request: ArcjetRequestLike,
    options?: {
      ipSrc?: string;
      correlationId?: string;
      metadata?: Record<string, string>;
      [characteristic: string]: unknown;
    },
    route?: string,
  ): Promise<ArcjetDecision>;
}

/**
 * `pathName` is supplied by the page and is a path only: never include the
 * query string, which can carry crisis searches and coordinates.
 */
function requestContext(request: ArcjetRequestLike, pathName: string) {
  return {
    host: request.headers.get('host') ?? 'unknown',
    pathName,
  };
}

function botFlagsOf(decision: ArcjetDecision) {
  let verified = false;
  let spoofed = false;
  for (const result of decision.results) {
    if (result.reason.isBot()) {
      verified ||= result.reason.verified;
      spoofed ||= result.reason.spoofed;
    }
  }
  return { botVerified: verified, botSpoofed: spoofed };
}

/**
 * The strongest bot identity on the decision or any of its rule results.
 * Each bot rule reports at most one (its primary identity); with several,
 * the strongest evidence wins. DRY_RUN results count: an identity says who
 * sent the request, whatever the rule's mode.
 */
export function botIdentityOf(
  decision: ArcjetDecision,
): ArcjetBotIdentitySummary | undefined {
  let best: ArcjetBotIdentitySummary | undefined;
  const consider = (reason: ArcjetDecision['reason']) => {
    if (!reason.isBot() || !reason.identity) return;
    if (
      !best ||
      EVIDENCE_STRENGTH[reason.identity.evidence] >
        EVIDENCE_STRENGTH[best.evidence]
    ) {
      best = reason.identity;
    }
  };
  consider(decision.reason);
  for (const result of decision.results) consider(result.reason);
  return best;
}

function ipSummaryOf(decision: ArcjetDecision): ArcjetIpSummary | undefined {
  const { ip } = decision;
  if (!ip.hasCountry() && !ip.hasASN()) return undefined;
  return {
    hosting: ip.isHosting(),
    vpn: ip.isVpn(),
    proxy: ip.isProxy(),
    relay: ip.isRelay(),
    tor: ip.isTor(),
    ...(ip.asnName && { asnName: ip.asnName }),
    ...(ip.country && { country: ip.country }),
  };
}

/**
 * Details common to every conclusion with a decision. `allowedBots` are the
 * identified bots the tenant's policy allows.
 */
function detailsOf(
  decision: ArcjetDecision,
  policy: BotPolicyOutcome | undefined,
): ArcjetDecisionDetails {
  const allowedBots = policy?.allowed ?? [];
  const ip = ipSummaryOf(decision);
  const botIdentity = botIdentityOf(decision);
  return {
    decisionId: decision.id,
    reasonType: decision.reason.type ?? 'unknown',
    // Only when non-empty: `recordArcjetTraffic` counts identified allowed
    // crawlers from it (crawler-traffic.ts).
    ...(allowedBots.length > 0 && { allowedBots }),
    ...botFlagsOf(decision),
    ...(botIdentity && { botIdentity }),
    ttl: decision.ttl,
    ruleResults: arcjetRuleResults(decision),
    ...(ip && { ip }),
  };
}

function errorMessageOf(decision: ArcjetDecision): string {
  if (decision.reason.isError()) return decision.reason.message;
  const errored = decision.results.find((r) => r.reason.isError());
  return errored?.reason.isError() ? errored.reason.message : 'unknown';
}

export interface ArcjetProtectOptions {
  /** Test seam for the per-minute header-log sampler. */
  sampleHeaderLog?: () => boolean;
  /** Where a DENY is enforced. */
  enforcement?: ArcjetEnforcement;
  /** Test seam: returns a stop() that yields timing for the wrapped call. */
  startTimer?: () => () => ArcjetTiming;
  /** Test seam: modes of the code rules (`CODE_RULE_MODES`). */
  codeRuleModes?: Record<CodeRuleName, RuleMode>;
}

function defaultStartTimer() {
  const start = performance.now();
  const elu = performance.eventLoopUtilization();
  return (): ArcjetTiming => ({
    durationMs: Math.round(performance.now() - start),
    eventLoopUtilization:
      Math.round(performance.eventLoopUtilization(elu).utilization * 1000) /
      1000,
  });
}

const ERROR_MESSAGE_MAX = 256;

/**
 * MBOA internal traffic. On the MBOA app ~70 req/min arrive through the
 * mn.gov proxy with only private hops in front of it (visitors on the
 * State of Minnesota network), so the SDK finds no global client IP and
 * cannot build a fingerprint. We pass the hop the mn.gov proxy appended
 * as `ipSrc` (see `internalIpSrc`), so these requests get a real
 * decision: browsers pass, bots are still detected by user agent. IP
 * reputation, geo and verified-bot checks cannot match a private
 * address, and everyone behind that hop shares one IP identity, so
 * these requests skip the per-IP rate limit (`arcjetClientFor`).
 * Scoped to that host AND that proxy: forwarding headers can be
 * spoofed, so on any other request a missing client IP goes to Arcjet
 * unchanged. With no usable hop at all, the request is allowed
 * (NO_CLIENT_IP) without calling Arcjet.
 */
function ipSrcFor(
  request: ArcjetRequestLike,
): { ipSrc: string | undefined } | undefined {
  if (!isMboaWithoutClientIp(request)) return undefined;
  return { ipSrc: internalIpSrc(request.headers.get('x-forwarded-for')) };
}

export function createArcjetProtect(
  client: ArcjetClientLike | undefined,
  options: ArcjetProtectOptions = {},
) {
  const sampleHeaderLog =
    options.sampleHeaderLog ??
    createMinuteSampler(FINGERPRINT_HEADER_LOG_MAX_PER_MINUTE);
  const enforcement = options.enforcement ?? ARCJET_ENFORCEMENT;
  const startTimer = options.startTimer ?? defaultStartTimer;
  const codeRuleModes = options.codeRuleModes ?? CODE_RULE_MODES;

  /**
   * One downstream sample per Arcjet decision. `SKIPPED`/`NO_CLIENT_IP`
   * return before this is called: no call happened. A failed decision that
   * reached the Decide API timeout is a timeout; any other failure is an
   * error.
   */
  function recordDecision(timing: ArcjetTiming, failed: boolean): void {
    let outcome: Outcome = 'ok';
    if (failed) {
      outcome = timing.durationMs >= ARCJET_TIMEOUT_MS ? 'timeout' : 'error';
    }
    recordDependency(
      'arcjet',
      toOperation('arcjet', 'decide'),
      outcome,
      timing.durationMs / 1000,
    );
  }

  function logNoClientIp(
    request: ArcjetRequestLike,
    pathName: string,
    log: ArcjetLog,
    ipSrc: string | undefined,
  ) {
    const base = {
      ...requestContext(request, pathName),
      ipSrc: ipSrc ? maskIp(ipSrc) : 'none',
      doConnectingIp: maskIp(request.headers.get('do-connecting-ip') ?? ''),
      forwardedFor: maskIpList(request.headers.get('x-forwarded-for') ?? ''),
    };
    if (sampleHeaderLog()) {
      log('debug', 'arcjet_no_client_ip', {
        ...base,
        headers: redactHeaders(request.headers),
      });
    } else {
      log('debug', 'arcjet_no_client_ip_sampled_out', base);
    }
  }

  /**
   * @param pathName Path only, never the query string.
   * @param call     Route, correlation ID, metadata, characteristics.
   */
  async function arcjetProtect(
    request: ArcjetRequestLike,
    pathName: string,
    log: ArcjetLog,
    call: ArcjetCallOptions = {},
  ): Promise<ArcjetProtectResult> {
    if (!client) return { denied: false, conclusion: 'SKIPPED' };

    const override = ipSrcFor(request);
    const ipSrc = override?.ipSrc;
    if (override) {
      logNoClientIp(request, pathName, log, ipSrc);
      if (!ipSrc) {
        return {
          denied: false,
          conclusion: 'NO_CLIENT_IP',
          reasonType: 'NO_CLIENT_IP',
        };
      }
    }

    const protectOptions = {
      ...call.characteristics,
      ...(ipSrc !== undefined && { ipSrc }),
      ...(call.correlationId && { correlationId: call.correlationId }),
      ...(call.metadata && { metadata: call.metadata }),
    };

    // Timed scope: only the protect call itself, not the MBOA probe above.
    const stopTimer = startTimer();
    let decision: ArcjetDecision;
    try {
      decision = await client.protect(
        request,
        // No options at all when there is nothing to pass.
        Object.keys(protectOptions).length ? protectOptions : undefined,
        call.route,
      );
    } catch (error) {
      const timing = stopTimer();
      // Fail open: a protection outage must never take the site down.
      recordDecision(timing, true);
      return {
        denied: false,
        conclusion: 'THREW',
        reasonType: 'THREW',
        errorType: error instanceof Error ? error.name : typeof error,
        errorMessage: (error instanceof Error
          ? error.message
          : String(error)
        ).slice(0, ERROR_MESSAGE_MAX),
        timing,
      };
    }
    const timing = stopTimer();
    // An ERROR decision carries no Decide API answer: no bot policy and no
    // code rules to apply to it.
    const errored = decision.isErrored();
    const policy = errored
      ? undefined
      : applyBotPolicy(decision, call.botVerdict, call.route);
    const base = detailsOf(decision, policy);
    const codeResults = errored
      ? []
      : codeRuleResults(
          {
            decision,
            request,
            context: call.context ?? {
              method: 'GET',
              queryKeys: [],
              clientReturning: undefined,
            },
            route: call.route,
            internal: ipSrc !== undefined,
          },
          codeRuleModes,
        );
    const details = {
      ...base,
      ruleResults: [...(base.ruleResults ?? []), ...codeResults],
      timing,
    };
    const policyDenied = policy ? isPolicyDenied(policy) : false;
    const codeDenied = !policyDenied && isCodeRuleDenial(codeResults);

    if (policyDenied || codeDenied) {
      const deniedBots = policy?.denied ?? [];
      const enforced = isEnforcedHost(request, enforcement);
      // A LIVE code rule counts as a filter denial (classification:
      // nefarious, `arcjet-classification.ts`); a bot the policy denies is a
      // BOT denial even when Arcjet itself allowed it.
      let reasonType = 'BOT';
      if (codeDenied) reasonType = 'FILTER';
      else if (policy?.otherRuleDenied) {
        reasonType = decision.reason.type ?? 'unknown';
      }
      recordDecision(timing, false);
      return enforced
        ? {
            ...details,
            denied: true,
            conclusion: 'DENY',
            deniedBots,
            reasonType,
          }
        : {
            ...details,
            denied: false,
            conclusion: 'DENIED_NOT_ENFORCED',
            deniedBots,
            reasonType,
          };
    }

    if (decision.isErrored()) {
      // Includes a Decide API timeout (ARCJET_TIMEOUT_MS): fail open.
      recordDecision(timing, true);
      return {
        ...details,
        denied: false,
        conclusion: 'ERROR',
        errorType: decision.reason.type,
        errorMessage: errorMessageOf(decision).slice(0, ERROR_MESSAGE_MAX),
      };
    }

    recordDecision(timing, false);
    return {
      ...details,
      denied: false,
      conclusion: decision.conclusion === 'CHALLENGE' ? 'CHALLENGE' : 'ALLOW',
    };
  }

  /** `enforcement` is exposed so callers/tests can see what is in effect. */
  return Object.assign(arcjetProtect, { enforcement });
}

/**
 * Default Decide API timeout. Arcjet targets about 30 ms per decision, and
 * the page waits for the decision before it fetches data, so this is the
 * worst-case added latency when Arcjet is slow. On timeout the decision
 * errors and the page fails open (served, recorded as an `ERROR`
 * `arcjet_decision`).
 */
export const ARCJET_DEFAULT_TIMEOUT_MS = 500;

/** `ARCJET_TIMEOUT_MS` as a positive integer, else the default. */
export function parseTimeoutMs(value: string | undefined): number {
  const ms = Number(value);
  return Number.isInteger(ms) && ms > 0 ? ms : ARCJET_DEFAULT_TIMEOUT_MS;
}

export const ARCJET_TIMEOUT_MS = parseTimeoutMs(process.env.ARCJET_TIMEOUT_MS);

const arcjetKey = process.env.ARCJET_KEY;

const sdkLogger = createLogger('arcjet');

/**
 * The SDK's own logging: debug/info to OTel only, warn/error to pino
 * (`sdk-log.ts`). Set `ARCJET_LOG_LEVEL=warn` in production.
 */
const arcjetSdkLog = createArcjetSdkLogger({
  otel: emitArcjetSdkLog,
  pino: (level, data, message) => sdkLogger[level](data, message),
});

function createArcjetClient(key: string, maxPerMinute?: number) {
  return arcjet({
    key,
    client: createRemoteClient({ timeout: ARCJET_TIMEOUT_MS }),
    proxies: ARCJET_PROXIES,
    rules: buildArcjetRules(maxPerMinute),
    log: arcjetSdkLog,
  });
}

/** With the per-IP rate limit (`ARCJET_RATE_LIMIT_PER_MINUTE`). */
const aj = arcjetKey ? createArcjetClient(arcjetKey) : undefined;
/** The same rules without the rate limit, for MBOA internal traffic. */
const ajWithoutRateLimit = arcjetKey
  ? createArcjetClient(arcjetKey, 0)
  : undefined;

type BaseClient = NonNullable<typeof aj>;

/** Per base client: route → base rules plus `routeRules(route)`, built once. */
const routeClients = new WeakMap<BaseClient, Map<string, BaseClient>>();

function withRouteRules(base: BaseClient, route: string | undefined) {
  if (!route) return base;
  let byRoute = routeClients.get(base);
  if (!byRoute) {
    byRoute = new Map();
    routeClients.set(base, byRoute);
  }
  let client = byRoute.get(route);
  if (!client) {
    const extra = routeRules(route);
    client = extra.length
      ? (base.withRule(extra) as unknown as BaseClient)
      : base;
    byRoute.set(route, client);
  }
  return client;
}

/**
 * Picks the client for a request. A request with an explicit `ipSrc` is MBOA
 * internal traffic (State of Minnesota network behind the mn.gov proxy):
 * that "IP" is the proxy's private hop, shared by every State visitor
 * (~70 req/min), so a per-IP limit would limit them all together. Those
 * requests skip the rate limit and keep the bot check.
 */
export function arcjetClientFor<Client>(
  options: { ipSrc?: string } | undefined,
  clients: { withRateLimit: Client; withoutRateLimit: Client },
): Client {
  return options?.ipSrc ? clients.withoutRateLimit : clients.withRateLimit;
}

/**
 * Run Arcjet on a page request. No-op (`SKIPPED`) without `ARCJET_KEY`.
 * Never throws.
 */
export const arcjetProtect = createArcjetProtect(
  aj &&
    ajWithoutRateLimit && {
      // The page passes the request from `buildArcjetRequest`; the narrower
      // type here only reflects what this module reads.
      protect: (request, options, route) =>
        withRouteRules(
          arcjetClientFor(options, {
            withRateLimit: aj,
            withoutRateLimit: ajWithoutRateLimit,
          }),
          route,
        ).protect(
          request as ArcjetNextRequest,
          // Custom characteristics are per route; the SDK's typed props are
          // the intersection of every rule's props.
          options as never,
        ),
    },
);
