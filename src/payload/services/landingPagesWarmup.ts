import { sql } from '@payloadcms/db-postgres';
import type { Payload, Where } from 'payload';

import {
  LANDING_SEARCH_TTL,
  type LandingSearchPage,
  landingSearch,
} from '@/app/(app)/features/landing-pages/server/landing-search';
import {
  parsePinsQuery,
  toPinsQuery,
} from '@/app/(app)/shared/lib/search-params';
import { findResourcePins } from '@/app/(app)/shared/services/search-pins-service';
import { findResources } from '@/app/(app)/shared/services/search-service';
import { getAppConfigForHost } from '@/app/(app)/shared/utils/appConfig';
import { createLogger } from '@/lib/logger';
import type { CachedAppConfig as AppConfig } from '@/app/(app)/shared/utils/buildAppConfig';
import type { LandingPageTopic } from '@/payload/payload-types';
import { getPayloadSingleton } from '@/payload/getPayloadSingleton';
import { tenantCanonicalHost } from '@/utils/canonicalHost';
import { mapWithLimit } from '@/utilities/mapWithLimit';
import { relationId } from '@/payload/utilities/relationId';

import { updateLandingCoverage } from './landingPagesCoverage';

const log = createLogger('landing-pages-warmup');

export const WARM_LANDING_PAGES_TASK = 'warmLandingPages';

/**
 * Pages warmed at once. Each page runs its search before its map pins, so
 * this is also the most requests a run keeps on Norse-API and
 * Elasticsearch, which serve visitors too. At about 300 ms a search, 10
 * warms 30,000 pages in about half an hour.
 */
export const WARMUP_CONCURRENCY = 10;

type Db = {
  execute: (query: ReturnType<typeof sql>) => Promise<unknown>;
};
const db = (payload: Payload): Db =>
  (payload.db as unknown as { drizzle: Db }).drizzle;

export type WarmupSummary = {
  tenants: number;
  pages: number;
  warmed: number;
  zeroResults: number;
  failed: number;
  /** Topic hubs warmed (`/{topic}`); they have no count. */
  hubs: number;
};

/**
 * The app config and locale a tenant's landing searches run with (its
 * default locale, on its canonical host), or null when it serves none.
 */
export async function landingSearchContext(
  tenantId: string,
): Promise<{ appConfig: AppConfig; locale: string } | null> {
  const payload = await getPayloadSingleton();
  const tenant = await payload.findByID({
    collection: 'tenants',
    id: tenantId,
    depth: 0,
  });
  const host = tenantCanonicalHost(tenant);
  const locale = tenant.defaultLocale ?? 'en';
  if (!host) {
    log.warn({ tenantId }, 'Tenant has no trusted domain; no landing search');
    return null;
  }
  const appConfig = await getAppConfigForHost(host, locale);
  if (!appConfig.featureFlags.enableLandingPages) return null;
  return { appConfig, locale };
}

/**
 * Warms and counts one tenant's live landing pages (docs/landing-pages.md,
 * "Warm-up and count job"): runs each page's search and map-pins search in
 * the tenant's default locale through the same builder as the page, writing
 * the keys it reads with a fresh 24 h TTL, and saves `resultCount` and
 * `countedAt`. Then warms each topic's hub, whose search (no region) is the
 * slowest. A failing page or hub is logged and skipped. Then stores the
 * pages' coverage decisions from the new counts (`updateLandingCoverage`);
 * counts never change a page's status or copy.
 */
export async function warmTenantLandingPages(
  tenantId: string,
  /**
   * Read cached searches instead of refreshing them: after Apply changes,
   * so only new pages, and pages whose cache expired, reach the search.
   */
  cached = false,
): Promise<Omit<WarmupSummary, 'tenants'>> {
  const payload = await getPayloadSingleton();
  const summary = { pages: 0, warmed: 0, zeroResults: 0, failed: 0, hubs: 0 };

  const context = await landingSearchContext(tenantId);
  if (!context) return summary;
  const { appConfig, locale } = context;

  const [{ docs: pages }, { docs: topics }] = await Promise.all([
    payload.find({
      collection: 'landing-pages',
      where: {
        and: [{ tenant: { equals: tenantId } }, { status: { equals: 'live' } }],
      },
      depth: 0,
      pagination: false,
      select: {
        topic: true,
        regionId: true,
        regionType: true,
        regionName: true,
        regionState: true,
      },
    }),
    payload.find({
      collection: 'landing-page-topics',
      where: { tenant: { equals: tenantId } },
      locale: locale as never,
      depth: 0,
      pagination: false,
      trash: true,
    }),
  ]);
  const topicsById = new Map<number, LandingPageTopic>(
    topics.map((topic) => [topic.id, topic]),
  );
  summary.pages = pages.length;

  const { searchEngine, resultsLimit, showAllResultsOnMap } = appConfig.search;
  const cache = { ttl: LANDING_SEARCH_TTL, refresh: !cached, landing: true };
  const topicOf = (topic: LandingPageTopic): LandingSearchPage['topic'] => ({
    name: topic.name ?? '',
    search: topic.search,
  });

  /** The page's first page of results and, when shown, its map pins. */
  const warm = async (page: LandingSearchPage) => {
    const { query } = await landingSearch(appConfig, page, locale);
    const result = await findResources(
      query,
      locale,
      1,
      resultsLimit,
      tenantId,
      searchEngine,
      { ...cache, record: false },
    );
    if (!result) throw new Error('Search returned no result');
    if (showAllResultsOnMap) {
      await findResourcePins(
        parsePinsQuery(toPinsQuery(query, locale, searchEngine)),
        locale,
        tenantId,
        cache,
      );
    }
    return result;
  };

  await mapWithLimit(pages, WARMUP_CONCURRENCY, async (page) => {
    const topic = topicsById.get(Number(relationId(page.topic)));
    if (!topic) return;
    try {
      const result = await warm({
        topic: topicOf(topic),
        region: {
          id: page.regionId,
          type: page.regionType,
          name: page.regionName,
          state: page.regionState,
        },
      });
      // Straight to the table: a Payload update would bump `updatedAt`,
      // which moves the sitemap's `lastmod` and the cache version.
      await db(payload).execute(sql`
        UPDATE lp_pages
        SET
          result_count = ${result.totalResults},
          counted_at = now()
        WHERE
          id = ${page.id}
      `);
      summary.warmed++;
      if (result.totalResults === 0) summary.zeroResults++;
    } catch (err) {
      summary.failed++;
      log.warn(
        { err, tenantId, pageId: page.id },
        'Landing page warm-up failed; skipped',
      );
    }
  });

  // Hubs: the topics that have a live page.
  const hubTopics = [
    ...new Set(pages.map((page) => Number(relationId(page.topic)))),
  ]
    .map((id) => topicsById.get(id))
    .filter((topic): topic is LandingPageTopic => !!topic);
  await mapWithLimit(hubTopics, WARMUP_CONCURRENCY, async (topic) => {
    try {
      await warm({ topic: topicOf(topic), region: null });
      summary.hubs++;
    } catch (err) {
      summary.failed++;
      log.warn(
        { err, tenantId, topicId: topic.id },
        'Landing hub warm-up failed; skipped',
      );
    }
  });

  log.info({ tenantId, locale, ...summary }, 'Landing pages warmed');
  await updateLandingCoverage(tenantId);
  return summary;
}

/** Every tenant with landing pages on, or the one given. */
export async function warmLandingPages(
  tenantId?: string | null,
  cached = false,
): Promise<WarmupSummary> {
  const payload = await getPayloadSingleton();
  let tenantIds: string[];
  if (tenantId) {
    tenantIds = [tenantId];
  } else {
    const { docs } = await payload.find({
      collection: 'resource-directories',
      where: { 'featureFlags.enableLandingPages': { equals: true } },
      depth: 0,
      pagination: false,
      select: { tenant: true },
    });
    tenantIds = [
      ...new Set(
        docs
          .map((doc) => doc.tenant)
          .map((tenant) =>
            typeof tenant === 'object' && tenant !== null ? tenant.id : tenant,
          )
          .filter((id): id is string => typeof id === 'string'),
      ),
    ];
  }

  const total: WarmupSummary = {
    tenants: 0,
    pages: 0,
    warmed: 0,
    zeroResults: 0,
    failed: 0,
    hubs: 0,
  };
  for (const id of tenantIds) {
    try {
      const summary = await warmTenantLandingPages(id, cached);
      total.tenants++;
      total.pages += summary.pages;
      total.warmed += summary.warmed;
      total.zeroResults += summary.zeroResults;
      total.failed += summary.failed;
      total.hubs += summary.hubs;
    } catch (err) {
      log.error(
        { err, tenantId: id },
        'Landing pages warm-up failed for tenant',
      );
    }
  }
  return total;
}

/** A tenant's own count runs: Apply changes and Recount results queue them. */
const tenantCountJobs = (tenantId: string): Where => ({
  and: [
    { taskSlug: { equals: WARM_LANDING_PAGES_TASK } },
    { 'input.tenantId': { equals: tenantId } },
    { completedAt: { exists: false } },
    { hasError: { not_equals: true } },
  ],
});

/**
 * Whether a count of the tenant's pages is waiting or running, for the
 * summary card. The nightly run, for every tenant, is not included.
 */
export async function getLandingCountStatus(
  tenantId: string,
): Promise<'idle' | 'queued' | 'running'> {
  const payload = await getPayloadSingleton();
  const { docs } = await payload.find({
    collection: 'payload-jobs',
    where: tenantCountJobs(tenantId),
    sort: '-createdAt',
    limit: 1,
    depth: 0,
    pagination: false,
  });
  const job = docs[0];
  if (!job) return 'idle';
  return job.processing ? 'running' : 'queued';
}

/**
 * Recount results: queues a fresh count of the tenant's live pages (new
 * searches, as at night), unless one is already waiting or running.
 */
export async function queueLandingRecount(
  tenantId: string,
): Promise<'queued' | 'running'> {
  const current = await getLandingCountStatus(tenantId);
  if (current !== 'idle') return current;
  const payload = await getPayloadSingleton();
  await payload.jobs.queue({
    task: WARM_LANDING_PAGES_TASK as 'warmLandingPages',
    input: { tenantId, cached: false },
    queue: 'landingPages',
  });
  log.info({ event: 'landing_recount_queued', tenantId }, 'Recount queued');
  return 'queued';
}
