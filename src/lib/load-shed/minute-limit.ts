import { cacheService } from '@/cacheService';
import { botOfUserAgent } from '@/lib/bot-policy/user-agent';

import { BUSY_TEXT, busyHeaders, renderBusyPage } from './busy-page';
import {
  LOAD_SHED_BOTS_TOTAL_FACTOR,
  LOAD_SHED_REDIS_TIMEOUT_MS,
  type LoadShedLimits,
  isLimitedMethod,
  loadShedRouteOf,
  readLoadShedLimits,
} from './config';
import { type WindowIncrement, createMinuteLimiter } from './limiters';
import { type LoadShedLimit, reportLoadShed } from './report';
import { tenantForHost } from './tenant-registry';

/**
 * The per-minute limits, run by the proxy before the page renders: it knows
 * the tenant (from the tenant basic config) and can answer with any status.
 * Counted in Redis across every instance. See docs/load-shedding.md.
 *
 * A request whose User-Agent names a catalog bot counts in that bot's own
 * bucket for the tenant (`<tenant>:bot:<label>`), capped also by all bot
 * buckets of the tenant together (`<tenant>:bots`), and not in the tenant's
 * bucket: a busy crawler can't use up the budget people need.
 */

export interface MinuteLimitDecision {
  allowed: boolean;
  /** Which limit answered 429; absent when allowed. */
  limit?: Extract<LoadShedLimit, 'minute' | 'bot_minute'>;
}

export type MinuteLimitDecider = (
  key: string,
  bot: string | undefined,
) => Promise<MinuteLimitDecision>;

/** Pure: Redis is injected (tests). */
export function createMinuteLimitDecider(options: {
  limits: Pick<LoadShedLimits, 'maxPerMinutePerTenant' | 'maxPerMinutePerBot'>;
  increment: WindowIncrement;
  timeoutMs: number;
  now?: () => number;
}): MinuteLimitDecider {
  const { limits, increment, timeoutMs, now } = options;
  const tenant = createMinuteLimiter({
    max: limits.maxPerMinutePerTenant,
    increment,
    timeoutMs,
    now,
  });
  const perBot = createMinuteLimiter({
    max: limits.maxPerMinutePerBot,
    increment,
    timeoutMs,
    now,
  });
  const allBots = createMinuteLimiter({
    max: limits.maxPerMinutePerBot * LOAD_SHED_BOTS_TOTAL_FACTOR,
    increment,
    timeoutMs,
    now,
  });

  return async (key, bot) => {
    if (bot && limits.maxPerMinutePerBot > 0) {
      // The bot's own bucket first: a bot already over its limit must not
      // use up the all-bots budget the others share. (Once over, the
      // limiter answers from memory, so this costs no Redis call.)
      const allowed =
        (await perBot(`${key}:bot:${bot}`)) && (await allBots(`${key}:bots`));
      return allowed
        ? { allowed: true }
        : { allowed: false, limit: 'bot_minute' };
    }
    return (await tenant(key))
      ? { allowed: true }
      : { allowed: false, limit: 'minute' };
  };
}

const DECIDER_KEY = Symbol.for('norse.loadShed.minuteDecider');
type GlobalWithDecider = typeof globalThis & {
  [DECIDER_KEY]?: MinuteLimitDecider;
};

function decider(): MinuteLimitDecider {
  const store = globalThis as GlobalWithDecider;
  store[DECIDER_KEY] ??= createMinuteLimitDecider({
    limits: readLoadShedLimits(),
    increment: (key, ttl) => cacheService.incrementInWindow(key, ttl),
    timeoutMs: LOAD_SHED_REDIS_TIMEOUT_MS,
  });
  return store[DECIDER_KEY];
}

export interface MinuteLimitRequest {
  method: string;
  /** Path without the base path (`request.nextUrl.pathname`). */
  pathname: string;
  host: string;
  /** True for RSC navigations: they get a plain-text 429. */
  rsc: boolean;
  userAgent?: string | null;
}

/**
 * The 429 for a request over a per-minute limit, or undefined to carry on.
 * Only full-page routes are counted (the proxy never sees `/api`). Never
 * throws: on any error the request goes through.
 */
export async function minuteLimitResponse(
  request: MinuteLimitRequest,
  tenantId: string | undefined,
): Promise<Response | undefined> {
  try {
    if (!isLimitedMethod(request.method)) return undefined;
    if (loadShedRouteOf(request.pathname, '') !== 'page') return undefined;

    const key = tenantId ?? `host:${request.host}`;
    const bot = botOfUserAgent(request.userAgent);
    const decision = await decider()(key, bot);
    if (decision.allowed) return undefined;

    reportLoadShed(decision.limit ?? 'minute', tenantId, request.host, bot);
    const html = !request.rsc;
    const body =
      request.method === 'HEAD'
        ? null
        : html
          ? renderBusyPage(tenantForHost(request.host))
          : BUSY_TEXT;
    return new Response(body, { status: 429, headers: busyHeaders(html) });
  } catch {
    return undefined;
  }
}
