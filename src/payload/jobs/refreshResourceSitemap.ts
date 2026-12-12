import type { TaskConfig } from 'payload';

import { refreshResourceSitemaps } from '../services/resourceSitemap';
import {
  REFRESH_RESOURCE_SITEMAP_TASK,
  RESOURCE_SITEMAP_QUEUE,
} from '../services/resourceSitemapRefresh';

/**
 * Lists every indexable tenant's resource ids from Norse-API and publishes
 * them to Redis for `/sitemaps/resources-{n}.xml` (docs/resource-sitemap.md).
 * Nightly for every tenant; queued for one tenant by hand
 * (`POST /api/resource-sitemap/refresh`).
 */
export const refreshResourceSitemap: TaskConfig<'refreshResourceSitemap'> = {
  slug: REFRESH_RESOURCE_SITEMAP_TASK,
  // A failed tenant keeps its previous list; the next night tries again.
  retries: 0,
  schedule: [
    // After the cache warm-up (midnight), before the landing warm-up (03:30).
    { cron: '30 1 * * *', queue: RESOURCE_SITEMAP_QUEUE },
  ],
  inputSchema: [{ name: 'tenantId', type: 'text' }],
  outputSchema: [
    { name: 'tenants', type: 'number', required: true },
    { name: 'published', type: 'number', required: true },
    { name: 'unchanged', type: 'number', required: true },
    { name: 'failed', type: 'number', required: true },
    { name: 'resources', type: 'number', required: true },
  ],
  handler: async ({ input }) => ({
    output: await refreshResourceSitemaps(input?.tenantId),
  }),
};
