import { sql } from '@payloadcms/db-postgres';
import type { Payload, Where } from 'payload';

import {
  LANDING_SEARCH_TTL,
  landingSearch,
} from '@/app/(app)/features/landing-pages/server/landing-search';
import {
  DEFAULT_RECOUNT_DAYS,
  type RecountMode,
  pagesToCount,
  positiveIntFromEnv,
} from '@/app/(app)/features/landing-pages/lib/recount';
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
 * Pages counted at once (`LANDING_WARMUP_CONCURRENCY`, default 10): the
 * most searches a run keeps on Norse-API and Elasticsearch, which serve
 * visitors too. At about 300 ms a search, 10 count 30,000 pages in about
 * half an hour.
 */
export const warmupConcurrency = (): number =>
  positiveIntFromEnv(process.env.LANDING_WARMUP_CONCURRENCY, 10);

/**
 * The nightly run counts each page again at least every this many nights
 * (`LANDING_RECOUNT_DAYS`, default 7), a `1 / days` share each night.
 */
export const recountDays = (): number =>
  positiveIntFromEnv(process.env.LANDING_RECOUNT_DAYS, DEFAULT_RECOUNT_DAYS);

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
 * Counts one tenant's live landing pages (docs/landing-pages.md, "Count
 * job"): picks the pages `mode` asks for (`pagesToCount`), runs each one's
 * first page of results in the tenant's default locale through the same
 * builder as the page (reading the page's cached search when a visitor
 * filled it, never writing it), and saves `resultCount` and `countedAt`.
 * A failing page is logged and skipped. Then stores the pages' coverage decisions
 * from the stored counts (`updateLandingCoverage`); counts never change a
 * page's status or copy.
 */
export async function warmTenantLandingPages(
  tenantId: string,
  mode: RecountMode = 'all',
): Promise<Omit<WarmupSummary, 'tenants'>> {
  const payload = await getPayloadSingleton();
  const summary = { pages: 0, warmed: 0, zeroResults: 0, failed: 0 };

  const context = await landingSearchContext(tenantId);
  if (!context) return summary;
  const { appConfig, locale } = context;

  const [{ docs: livePages }, { docs: topics }] = await Promise.all([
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
        countedAt: true,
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
  const pages = pagesToCount(livePages, mode, recountDays());
  summary.pages = pages.length;

  const { searchEngine, resultsLimit } = appConfig.search;
  // Counting only: a search a visitor already cached is read, but nothing is
  // written (warming pages that nobody may visit that day cost searches and
  // saved little). Recount results (`all`) searches again for fresh counts.
  const cache = {
    ttl: LANDING_SEARCH_TTL,
    refresh: mode === 'all',
    landing: true,
    record: false,
    cacheWrite: false,
  };

  await mapWithLimit(pages, warmupConcurrency(), async (page) => {
    const topic = topicsById.get(Number(relationId(page.topic)));
    if (!topic) return;
    try {
      const { query } = await landingSearch(
        appConfig,
        {
          topic: { name: topic.name ?? '', search: topic.search },
          region: {
            id: page.regionId,
            type: page.regionType,
            name: page.regionName,
            state: page.regionState,
          },
        },
        locale,
      );
      const result = await findResources(
        query,
        locale,
        1,
        resultsLimit,
        tenantId,
        searchEngine,
        cache,
      );
      if (!result || result.failed) throw new Error('Search failed');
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

  log.info({ tenantId, locale, mode, ...summary }, 'Landing pages counted');
  // The nightly slice keeps the tenant's caches (see `updateLandingCoverage`);
  // Apply changes and Recount results show their decisions within a minute.
  await updateLandingCoverage(tenantId, undefined, {
    touch: mode !== 'slice',
  });
  return summary;
}

/**
 * Every tenant with landing pages on, one after another, each with its
 * nightly slice; or the one given: only its new pages after Apply changes
 * (`cached`), every page for Recount results.
 */
export async function warmLandingPages(
  tenantId?: string | null,
  cached = false,
): Promise<WarmupSummary> {
  const mode: RecountMode = !tenantId ? 'slice' : cached ? 'new' : 'all';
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
  };
  for (const id of tenantIds) {
    try {
      const summary = await warmTenantLandingPages(id, mode);
      total.tenants++;
      total.pages += summary.pages;
      total.warmed += summary.warmed;
      total.zeroResults += summary.zeroResults;
      total.failed += summary.failed;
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
