import { cacheService } from '@/cacheService';
import { botOfUserAgent } from '@/lib/bot-policy/user-agent';

import { botLaneOf } from './bot-lane';
import { BUSY_TEXT, busyHeaders, renderBusyPage } from './busy-page';
import {
  type BotLane,
  LOAD_SHED_REDIS_TIMEOUT_MS,
  type LoadShedLimits,
  botRouteOf,
  isLandingPath,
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
 * bucket across all tenants (`bot:<label>`), on every page, and not in the
 * tenant's bucket: a busy crawler can't use up the budget people need, nor
 * multiply its own by crawling many tenants.
 *
 * Landing pages have a bucket of their own per tenant (`landing:<tenant>`),
 * only for clients that name no bot and sent no session cookie: scrapers that
 * look like a browser and change IP on every request. People get the cookie
 * with their first answer, the busy page included, so they count once.
 */

export interface MinuteLimitDecision {
  allowed: boolean;
  /** Which limit answered 429; absent when allowed. */
  limit?: Extract<LoadShedLimit, 'minute' | 'landing_minute' | 'bot_minute'>;
}

export interface MinuteLimitQuery {
  /** Tenant id, else `host:<host>`. */
  key: string;
  /** The bot the User-Agent names. */
  bot: string | undefined;
  /** True on the pages limited for people (`loadShedRouteOf`). */
  limitedForPeople: boolean;
  /** A landing page (`isLandingPath`) asked for without a session cookie. */
  newOnLandingPage: boolean;
}

export type MinuteLimitDecider = (
  query: MinuteLimitQuery,
) => Promise<MinuteLimitDecision>;

/** Pure: Redis is injected (tests). */
export function createMinuteLimitDecider(options: {
  limits: Pick<
    LoadShedLimits,
    'maxPerMinutePerTenant' | 'landingMaxPerMinute' | 'botLanes'
  >;
  increment: WindowIncrement;
  timeoutMs: number;
  now?: () => number;
}): MinuteLimitDecider {
  const { limits, ...shared } = options;
  const tenant = createMinuteLimiter({
    ...shared,
    max: limits.maxPerMinutePerTenant,
  });
  const landing = createMinuteLimiter({
    ...shared,
    max: limits.landingMaxPerMinute,
  });
  const lanes: Record<BotLane, ReturnType<typeof createMinuteLimiter>> = {
    search_engine: createMinuteLimiter({
      ...shared,
      max: limits.botLanes.search_engine.maxPerMinute,
    }),
    bot: createMinuteLimiter({
      ...shared,
      max: limits.botLanes.bot.maxPerMinute,
    }),
  };

  return async ({ key, bot, limitedForPeople, newOnLandingPage }) => {
    const lane = bot ? botLaneOf(bot) : undefined;
    if (lane && limits.botLanes[lane].maxPerMinute > 0) {
      return (await lanes[lane](`bot:${bot}`))
        ? { allowed: true }
        : { allowed: false, limit: 'bot_minute' };
    }
    // Never a named bot, even with its lane off: Google must reach these pages.
    if (newOnLandingPage && !bot) {
      return (await landing(`landing:${key}`))
        ? { allowed: true }
        : { allowed: false, limit: 'landing_minute' };
    }
    if (!limitedForPeople) return { allowed: true };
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
  /** The client sent a `session-id` cookie. */
  returning: boolean;
}

export interface MinuteLimitRefusal {
  response: Response;
  limit: NonNullable<MinuteLimitDecision['limit']>;
}

/**
 * The 429 for a request over a per-minute limit, or undefined to carry on.
 * Only pages are counted (the proxy never sees `/api`): the directory pages
 * for people, landing pages for clients without a session cookie, every page
 * for named bots. Never throws: on any error the request goes through.
 */
export async function minuteLimitResponse(
  request: MinuteLimitRequest,
  tenantId: string | undefined,
): Promise<MinuteLimitRefusal | undefined> {
  try {
    if (!isLimitedMethod(request.method)) return undefined;
    if (botRouteOf(request.pathname, '') !== 'page') return undefined;

    const key = tenantId ?? `host:${request.host}`;
    const bot = botOfUserAgent(request.userAgent);
    const decision = await decider()({
      key,
      bot,
      limitedForPeople: loadShedRouteOf(request.pathname, '') === 'page',
      newOnLandingPage:
        !request.returning && isLandingPath(request.pathname, ''),
    });
    if (decision.allowed) return undefined;

    const limit = decision.limit ?? 'minute';
    reportLoadShed(limit, tenantId, request.host, bot);
    const html = !request.rsc;
    const body =
      request.method === 'HEAD'
        ? null
        : html
          ? renderBusyPage(tenantForHost(request.host))
          : BUSY_TEXT;
    return {
      response: new Response(body, {
        status: 429,
        headers: busyHeaders(html),
      }),
      limit,
    };
  } catch {
    return undefined;
  }
}
