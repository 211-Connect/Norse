import type { IncomingMessage, ServerResponse } from 'node:http';
import http from 'node:http';

import { parseHost } from '@/app/(app)/shared/utils/parseHost';
import { botOfUserAgent } from '@/lib/bot-policy/user-agent';
import { isTelemetryReady, norseMeter } from '@/lib/telemetry/meter';
import { pageRouteGroup } from '@/lib/telemetry/page-route';
import {
  type RequestRecord,
  recordRequest,
  requestOutcomeOf,
} from '@/lib/telemetry/requests';

import { botLaneOf } from './bot-lane';
import { BUSY_TEXT, busyHeaders, renderBusyPage } from './busy-page';
import {
  type BotLane,
  botRouteOf,
  isLimitedMethod,
  loadShedRouteOf,
  normalizedBasePath,
  readLoadShedLimits,
  stripBasePath,
} from './config';
import { type ConcurrencyLimiter, createConcurrencyLimiter } from './limiters';
import { type LoadShedLimit, reportLoadShed } from './report';
import { type LoadShedTenant, tenantForHost } from './tenant-registry';

/**
 * The concurrency limits (per tenant for people, per lane for named bots)
 * and the request counts, at the HTTP level: the only place that
 * sees both when a request arrives and when its response is finished
 * (`close`), whether it ends normally, errors or the client goes away.
 * Installed once per process from `register()` (instrumentation.ts), only
 * for processes that serve the public app. See docs/load-shedding.md.
 */

export interface LoadShedHandlerOptions {
  /** People and unnamed clients, per tenant; absent = off. */
  limiter?: ConcurrencyLimiter;
  /**
   * Named bots, one key per lane across all tenants. They take no tenant
   * slot; a lane without a limiter is off and its bots count as people.
   */
  botLimiters?: Partial<Record<BotLane, ConcurrencyLimiter>>;
  tenantForHost: (host: string) => LoadShedTenant | undefined;
  onShed: (
    limit: LoadShedLimit,
    tenantId: string | undefined,
    host: string,
    crawler?: string,
  ) => void;
  basePath: string;
  /** Called once per page or search API request, when its response closes. */
  onRequest?: (record: RequestRecord) => void;
}

/** True for client-side navigations and prefetches (React Server Components). */
export function isRscRequest(
  req: Pick<IncomingMessage, 'headers' | 'url'>,
): boolean {
  return req.headers.rsc === '1' || (req.url ?? '').includes('_rsc=');
}

/** Writes the 429 for a request over a limit. */
export function writeBusyResponse(
  req: Pick<IncomingMessage, 'headers' | 'url' | 'method'>,
  res: ServerResponse,
  tenant: LoadShedTenant | undefined,
  html: boolean,
): void {
  res.writeHead(429, busyHeaders(html));
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  res.end(html ? renderBusyPage(tenant) : BUSY_TEXT);
}

/**
 * Returns a handler that either answers 429 (and returns true, so Next.js
 * never sees the request) or takes a slot released on `close` (false).
 */
export function createLoadShedHandler({
  limiter,
  botLimiters = {},
  tenantForHost: lookup,
  onShed,
  basePath,
  onRequest,
}: LoadShedHandlerOptions) {
  return function handle(req: IncomingMessage, res: ServerResponse): boolean {
    try {
      if (!isLimitedMethod(req.method)) return false;
      const pathname = (req.url ?? '/').split('?', 1)[0];
      // Cheap exit for assets and API calls, before reading the User-Agent.
      const botRoute = botRouteOf(pathname, basePath);
      if (!botRoute) return false;

      const userAgent = req.headers['user-agent'];
      const bot = botOfUserAgent(
        typeof userAgent === 'string' ? userAgent : undefined,
      );
      const host = parseHost(String(req.headers.host ?? ''));

      // Before any limit, so a refused request is counted too.
      let busy = false;
      if (onRequest) {
        res.once('close', () => {
          // Looked up now: the proxy may have resolved the tenant meanwhile.
          const tenantId = lookup(host)?.tenantId;
          onRequest({
            crawler: bot,
            tenant: tenantId ? { id: tenantId, host } : undefined,
            routeGroup: pageRouteGroup(stripBasePath(pathname, basePath)),
            outcome: requestOutcomeOf(res.statusCode, {
              busy,
              finished: res.writableFinished,
            }),
          });
        });
      }

      const lane = bot ? botLaneOf(bot) : undefined;
      const laneLimiter = lane && botLimiters[lane];
      const route = laneLimiter
        ? botRoute
        : loadShedRouteOf(pathname, basePath);
      const active = laneLimiter ?? limiter;
      if (!route || !active) return false;

      const tenant = lookup(host);
      const key =
        laneLimiter && lane ? lane : (tenant?.tenantId ?? `host:${host}`);

      const release = active.tryAcquire(key);
      if (!release) {
        busy = true;
        onShed(
          laneLimiter ? 'bot_concurrency' : 'concurrency',
          tenant?.tenantId,
          host,
          bot,
        );
        writeBusyResponse(
          req,
          res,
          tenant,
          route === 'page' && !isRscRequest(req),
        );
        return true;
      }
      res.once('close', release);
      return false;
    } catch {
      // A bug here must never take the site down: let Next.js serve it.
      return false;
    }
  };
}

const INSTALLED_KEY = Symbol.for('norse.loadShed.httpHookInstalled');
type GlobalWithHook = typeof globalThis & { [INSTALLED_KEY]?: boolean };

function observeInFlight(
  limiter: ConcurrencyLimiter | undefined,
  botLimiters: Partial<Record<BotLane, ConcurrencyLimiter>>,
): () => void {
  let registered = false;
  return () => {
    if (registered || !isTelemetryReady()) return;
    registered = true;
    try {
      norseMeter()
        .createObservableGauge('norse.load_shed.in_flight', {
          description:
            'Limited page requests in flight per tenant on this instance',
        })
        .addCallback((result) => {
          for (const [tenant, count] of limiter?.inFlight() ?? []) {
            result.observe(count, {
              tenant: tenant.startsWith('host:') ? 'unknown' : tenant,
            });
          }
        });
      norseMeter()
        .createObservableGauge('norse.load_shed.bots_in_flight', {
          description: 'Named bot requests in flight per lane on this instance',
        })
        .addCallback((result) => {
          for (const [lane, laneLimiter] of Object.entries(botLimiters)) {
            result.observe(laneLimiter.inFlight().get(lane) ?? 0, { lane });
          }
        });
    } catch {
      // Telemetry must never break a request.
    }
  };
}

/**
 * Wraps `http.Server.prototype.emit` so every `request` event passes the
 * concurrency limits first, and is counted when it ends. Idempotent. Still
 * counts when every limit is 0.
 */
export function installLoadShedHook(): void {
  const store = globalThis as GlobalWithHook;
  if (store[INSTALLED_KEY]) return;
  store[INSTALLED_KEY] = true;

  const { maxConcurrentPerTenant, botLanes } = readLoadShedLimits();
  const limiterFor = (max: number) =>
    max > 0 ? createConcurrencyLimiter(max) : undefined;
  const limiter = limiterFor(maxConcurrentPerTenant);
  const searchEngine = limiterFor(botLanes.search_engine.maxConcurrent);
  const otherBots = limiterFor(botLanes.bot.maxConcurrent);

  const botLimiters = {
    ...(searchEngine && { search_engine: searchEngine }),
    ...(otherBots && { bot: otherBots }),
  };
  const ensureGauge = observeInFlight(limiter, botLimiters);
  const handle = createLoadShedHandler({
    limiter,
    botLimiters,
    tenantForHost,
    onShed: reportLoadShed,
    basePath: normalizedBasePath(),
    onRequest: recordRequest,
  });

  const originalEmit = http.Server.prototype.emit;
  http.Server.prototype.emit = function emitWithLoadShed(
    this: http.Server,
    event: string | symbol,
    ...args: unknown[]
  ): boolean {
    if (event === 'request') {
      ensureGauge();
      if (handle(args[0] as IncomingMessage, args[1] as ServerResponse)) {
        return true;
      }
    }
    return originalEmit.call(this, event, ...args);
  } as typeof originalEmit;
}
