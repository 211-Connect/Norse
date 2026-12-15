import { cache } from 'react';

import { withCache } from '@/utilities/withCache';

import type {
  ResourceSitemapEntry,
  ResourceSitemapManifest,
} from '../lib/resourceSitemap';

/**
 * The resource sitemap as the public app reads it (docs/resource-sitemap.md):
 * only what the `refreshResourceSitemap` job wrote to Redis, through the
 * memory cache. Never Norse-API, MongoDB or Postgres: a miss is "no resource
 * files", not a fetch.
 */

const nothing = async () => null;

/** The tenant's live manifest, or null when the job has not built one. */
export const getResourceSitemapManifest = cache(
  async (tenantId: string): Promise<ResourceSitemapManifest | null> =>
    withCache<ResourceSitemapManifest | null>(
      `resource_sitemap:${tenantId}`,
      nothing,
      {
        redis: true,
        memory: true,
      },
    ),
);

/** File `n` (from 1) of the manifest's version, or null when it is gone. */
export async function getResourceSitemapFile(
  tenantId: string,
  manifest: ResourceSitemapManifest,
  n: number,
): Promise<ResourceSitemapEntry[] | null> {
  if (n < 1 || n > manifest.files.length) return null;
  return withCache<ResourceSitemapEntry[] | null>(
    `resource_sitemap_file:${tenantId}:${manifest.version}:${n}`,
    nothing,
    { redis: true, memory: true },
  );
}
