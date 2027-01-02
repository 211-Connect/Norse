import { parseHost } from '@/app/(app)/shared/utils/parseHost';
import { crawlerTrafficInternalApiClient, getInternalHeaders } from '@/lib/api';
import type { ArcjetLog, ArcjetProtectResult } from '@/lib/arcjet';
import {
  classifyBlockedTraffic,
  classifyBot,
} from '@/lib/arcjet-classification';
import { getTenantByHost } from '@/lib/cms/tenants';
import {
  type CrawlerTrafficCounter,
  type CrawlerTrafficEvent,
  createCrawlerTrafficCounter,
} from '@/lib/crawler-traffic-counter';
import { crawlersOf } from '@/lib/bot-policy/crawlers';
import { botOfUserAgent } from '@/lib/bot-policy/user-agent';
import { describeError } from '@/lib/describe-error';
import { createLogger } from '@/lib/logger';

/** A push that takes longer is abandoned and retried on the next flush. */
export const CRAWLER_TRAFFIC_PUSH_TIMEOUT_MS = 10_000;

/**
 * Shared "unknown" tenant (nil UUID, so it passes Norse-API's `x-tenant-id`
 * check) for requests on a host that matches no tenant. Counted, not
 * dropped, so a domain missing from `trustedDomains` shows up in
 * Norse-API instead of disappearing.
 */
export const UNKNOWN_TENANT_ID = '00000000-0000-0000-0000-000000000000';

const COUNTER_KEY = Symbol.for('norse.crawlerTrafficCounter');

type GlobalWithCounter = typeof globalThis & {
  [COUNTER_KEY]?: CrawlerTrafficCounter;
};

const logger = createLogger('crawler-traffic');
const defaultLog: ArcjetLog = (level, event, data) => {
  logger[level]({ event, ...data });
};

/**
 * The unknown tenant has no Payload document, so no Norse API key to look
 * up: it is pushed with the internal key only.
 */
function unknownTenantHeaders(): Record<string, string> {
  const internalApiKey = process.env.INTERNAL_API_KEY;
  if (!internalApiKey) throw new Error('INTERNAL_API_KEY is not configured');
  return {
    'x-api-version': '1',
    'x-tenant-id': UNKNOWN_TENANT_ID,
    'x-internal-api-key': internalApiKey,
  };
}

/**
 * One counter per server process, on globalThis so a dev reload or a
 * second copy of this module in another bundle (the proxy, the
 * instrumentation hook, pages) does not start a second flush timer.
 */
function getCounter(log: ArcjetLog): CrawlerTrafficCounter {
  const store = globalThis as GlobalWithCounter;
  if (store[COUNTER_KEY]) return store[COUNTER_KEY];

  const counter = createCrawlerTrafficCounter({
    log,
    push: async (tenantId, buckets) => {
      await crawlerTrafficInternalApiClient.crawlerTrafficInternalControllerRecord(
        { buckets },
        {
          headers:
            tenantId === UNKNOWN_TENANT_ID
              ? unknownTenantHeaders()
              : await getInternalHeaders(tenantId),
          cache: 'no-store',
          signal: AbortSignal.timeout(CRAWLER_TRAFFIC_PUSH_TIMEOUT_MS),
        },
      );
    },
  });

  // Best effort: push the last partial minute when the instance is stopped
  // (deploy, scale-in). Whatever does not finish before exit is lost.
  process.once?.('SIGTERM', () => void counter.flush());

  store[COUNTER_KEY] = counter;
  return counter;
}

/** Count one request. Synchronous, never throws. */
export function recordCrawlerTraffic(
  event: CrawlerTrafficEvent,
  log: ArcjetLog = defaultLog,
): void {
  try {
    getCounter(log).record(event);
  } catch (error) {
    log('warn', 'crawler_traffic_record_failed', describeError(error));
  }
}

/** The stored classification of a crawler name; `unknown` for none. */
export function classificationOfCrawler(
  crawler: string | undefined,
): CrawlerTrafficEvent['classification'] {
  return crawler ? classifyBot(crawler).classification : 'unknown';
}

/**
 * What an Arcjet decision counts as, or null when it is not counted (a
 * person, or an unidentified client Arcjet let through):
 * - DENY by Arcjet's per-IP rate limit → `ip_rate_limited`; any other DENY
 *   → `blocked` (the load limits count `busy` and `rate_limited`,
 *   `load-shed/report.ts`);
 * - denied on an observe-only host → `logged`;
 * - allowed with an identified crawler (e.g. Googlebot) → `allowed`.
 *
 * A request carrying several crawler names is counted once, under the
 * first denied (or, when allowed, the first allowed) name. A denial that
 * names no bot (the per-IP rate limit stops before the bot rule) is counted
 * under the one its User-Agent names, so a search engine over that limit can
 * be seen.
 */
export function crawlerTrafficOf(
  result: ArcjetProtectResult,
  userAgent?: string | null,
): Omit<CrawlerTrafficEvent, 'tenantId'> | null {
  if (
    result.conclusion === 'DENY' ||
    result.conclusion === 'DENIED_NOT_ENFORCED'
  ) {
    const { classification, bot } = classifyBlockedTraffic(result);
    const named = bot || botOfUserAgent(userAgent);
    let outcome: CrawlerTrafficEvent['outcome'] = 'logged';
    if (result.conclusion === 'DENY') {
      outcome =
        result.reasonType === 'RATE_LIMIT' ? 'ip_rate_limited' : 'blocked';
    }
    return {
      crawler: named ?? '',
      outcome,
      classification:
        !bot && classification === 'unknown'
          ? classificationOfCrawler(named)
          : classification,
    };
  }

  const [crawler] = crawlersOf(result.allowedBots);
  if (
    crawler &&
    (result.conclusion === 'ALLOW' || result.conclusion === 'CHALLENGE')
  ) {
    return {
      crawler,
      outcome: 'allowed',
      classification: classifyBot(crawler).classification,
    };
  }

  return null;
}

/**
 * Count one Arcjet decision for the tenant that owns `rawHost`. Runs in
 * `after()`, so it never delays the response; never throws.
 *
 * A host that matches no tenant is counted for `UNKNOWN_TENANT_ID`. The
 * page only renders for a host the proxy resolved to a tenant, so this
 * should not happen; if it does, the counts make it visible.
 */
export async function recordArcjetTraffic(
  rawHost: string,
  result: ArcjetProtectResult,
  log: ArcjetLog = defaultLog,
  userAgent?: string | null,
): Promise<void> {
  try {
    const event = crawlerTrafficOf(result, userAgent);
    if (!event) return;

    const tenant = await getTenantByHost(parseHost(rawHost));
    recordCrawlerTraffic(
      { tenantId: tenant ? String(tenant.id) : UNKNOWN_TENANT_ID, ...event },
      log,
    );
  } catch (error) {
    log('warn', 'crawler_traffic_record_failed', describeError(error));
  }
}
