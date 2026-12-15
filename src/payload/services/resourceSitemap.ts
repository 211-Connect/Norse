import type { Where } from 'payload';

import { cacheService } from '@/cacheService';
import { resourceIdsInternalApiClient } from '@/lib/api/clients';
import { getInternalHeaders } from '@/lib/api/getInternalApiHeaders';
import { createLogger } from '@/lib/logger';
import { getPayloadSingleton } from '@/payload/getPayloadSingleton';
import { tenantCanonicalHost } from '@/utils/canonicalHost';

import {
  type FetchResourceIdPage,
  REFRESH_RESOURCE_SITEMAP_TASK,
  RESOURCE_IDS_PAGE_SIZE,
  RESOURCE_IDS_PAGE_TIMEOUT_MS,
  RESOURCE_SITEMAP_QUEUE,
  type ResourceSitemapDeps,
  type ResourceSitemapSummary,
  refreshTenantsResourceSitemaps,
} from './resourceSitemapRefresh';

const log = createLogger('resource-sitemap');

/**
 * The resource sitemap job wired to Norse-API (generated SDK client), Redis
 * and Payload (docs/resource-sitemap.md). Runs in the CMS process. The logic
 * is in `resourceSitemapRefresh.ts`.
 */

/** One page of the tenant's ids, through the generated SDK client. */
const fetchPageFromApi: FetchResourceIdPage = async (tenantId, cursor) => {
  const response =
    await resourceIdsInternalApiClient.resourceIdsInternalControllerListIds(
      { limit: RESOURCE_IDS_PAGE_SIZE, ...(cursor ? { cursor } : {}) },
      {
        headers: await getInternalHeaders(tenantId),
        cache: 'no-store',
        signal: AbortSignal.timeout(RESOURCE_IDS_PAGE_TIMEOUT_MS),
      },
    );
  return response.data;
};

const defaultDeps: ResourceSitemapDeps = {
  fetchPage: fetchPageFromApi,
  store: cacheService,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => new Date(),
};

/**
 * Tenants whose host may be indexed: a trusted domain to build URLs on and
 * not `noindex`. The deployment-wide gate (`shouldBlockCrawlers`) is applied
 * by the routes, not here, so the list exists before indexing is switched on.
 */
export async function indexableTenantIds(): Promise<string[]> {
  const payload = await getPayloadSingleton();
  const { docs } = await payload.find({
    collection: 'tenants',
    depth: 0,
    pagination: false,
    select: { trustedDomains: true, seo: true },
  });
  return docs
    .filter((tenant) => !tenant.seo?.noindex && tenantCanonicalHost(tenant))
    .map((tenant) => String(tenant.id));
}

/** A tenant's own runs that are waiting or running. */
const tenantRuns = (tenantId: string): Where => ({
  and: [
    { taskSlug: { equals: REFRESH_RESOURCE_SITEMAP_TASK } },
    { 'input.tenantId': { equals: tenantId } },
    { completedAt: { exists: false } },
    { hasError: { not_equals: true } },
  ],
});

/**
 * Queues a refresh of one tenant's resource sitemap, unless one is already
 * waiting or running.
 */
export async function queueResourceSitemapRefresh(
  tenantId: string,
): Promise<'queued' | 'running'> {
  const payload = await getPayloadSingleton();
  const { docs } = await payload.find({
    collection: 'payload-jobs',
    where: tenantRuns(tenantId),
    limit: 1,
    depth: 0,
    pagination: false,
  });
  if (docs[0]) return docs[0].processing ? 'running' : 'queued';
  await payload.jobs.queue({
    task: REFRESH_RESOURCE_SITEMAP_TASK as 'refreshResourceSitemap',
    input: { tenantId },
    queue: RESOURCE_SITEMAP_QUEUE,
  });
  log.info({ tenantId }, 'Resource sitemap refresh queued');
  return 'queued';
}

/** Every indexable tenant (or the one given), one after another. */
export async function refreshResourceSitemaps(
  tenantId?: string | null,
): Promise<ResourceSitemapSummary> {
  const tenantIds = tenantId ? [tenantId] : await indexableTenantIds();
  return refreshTenantsResourceSitemaps(tenantIds, defaultDeps);
}
