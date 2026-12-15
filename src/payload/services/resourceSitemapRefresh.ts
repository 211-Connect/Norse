import type {
  ResourceSitemapEntry,
  ResourceSitemapManifest,
} from '@/app/(app)/features/resource-sitemap/lib/resourceSitemap';
import {
  assignResourceSitemapFiles,
  resourceSitemapManifest,
  toResourceSitemapEntry,
} from '@/app/(app)/features/resource-sitemap/lib/resourceSitemap';
import type { ResourceIdPageDto } from '@/lib/api/generated/data-contracts';
import { createLogger } from '@/lib/logger';
import type { CacheKey } from '@/utilities/withCache';

const log = createLogger('resource-sitemap');

/**
 * The resource sitemap job's logic (docs/resource-sitemap.md): list a
 * tenant's resource ids page by page, keep each published resource in its
 * file, publish files and manifest in one Redis transaction. Its Norse-API
 * client, Redis and clock are passed in (`resourceSitemap.ts` wires the real
 * ones), so tests run it against fakes.
 */

export const REFRESH_RESOURCE_SITEMAP_TASK = 'refreshResourceSitemap';
export const RESOURCE_SITEMAP_QUEUE = 'sitemaps';

/** Ids per Norse-API request (the endpoint's default; it allows 10,000). */
export const RESOURCE_IDS_PAGE_SIZE = 5_000;
/**
 * Per request. With the covering index a page takes well under a second;
 * without it MBOA's whole list took about 120 s, so a page can take tens of
 * seconds and must not be cut short.
 */
export const RESOURCE_IDS_PAGE_TIMEOUT_MS = 180_000;
/** Tries per page (a 502/503 or a timeout is retried after a pause). */
export const RESOURCE_IDS_PAGE_ATTEMPTS = 3;
const RETRY_PAUSE_MS = 5_000;
/** Guard against a cursor that never ends: 2,000 pages of 5,000 = 10 M ids. */
const MAX_PAGES = 2_000;

/**
 * How long a published list lives in Redis. Refreshed every night, so it
 * only runs out when the job has failed for that tenant for a month.
 */
export const RESOURCE_SITEMAP_TTL = 30 * 24 * 60 * 60;
/**
 * A replaced version's files stay this long, so an instance still holding
 * the old manifest in memory (up to a minute) serves its files.
 */
export const REPLACED_VERSION_TTL = 60 * 60;

export const manifestKey = (tenantId: string): CacheKey =>
  `resource_sitemap:${tenantId}`;
export const fileKey = (
  tenantId: string,
  version: string,
  n: number,
): CacheKey => `resource_sitemap_file:${tenantId}:${version}:${n}`;

export type FetchResourceIdPage = (
  tenantId: string,
  cursor: string | null,
) => Promise<ResourceIdPageDto>;

/** Where the job reads the last published list and publishes the new one. */
export type ResourceSitemapStore = {
  get: (key: string) => Promise<string | null>;
  setAtomically: (
    entries: { key: string; value: string; ttl: number }[],
    expire: { key: string; ttl: number }[],
  ) => Promise<void>;
};

export type ResourceSitemapDeps = {
  fetchPage: FetchResourceIdPage;
  store: ResourceSitemapStore;
  sleep: (ms: number) => Promise<void>;
  now: () => Date;
};

/** `Response` (the SDK throws the failed response) or Error → a log field. */
export const describeError = (error: unknown) =>
  error instanceof Response
    ? `HTTP ${error.status}`
    : error instanceof Error
      ? error.message
      : String(error);

/**
 * Every id of the tenant, page by page, one request at a time. A page that
 * fails is tried again (`RESOURCE_IDS_PAGE_ATTEMPTS`) from the same cursor;
 * when it still fails the whole listing throws, so a partial list is never
 * returned.
 */
export async function listTenantResourceIds(
  tenantId: string,
  deps: Pick<ResourceSitemapDeps, 'fetchPage' | 'sleep'>,
): Promise<{ entries: ResourceSitemapEntry[]; pages: number }> {
  const entries: ResourceSitemapEntry[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  for (let pages = 1; pages <= MAX_PAGES; pages++) {
    let page: ResourceIdPageDto | undefined;
    for (let attempt = 1; !page; attempt++) {
      try {
        page = await deps.fetchPage(tenantId, cursor);
      } catch (error) {
        if (attempt >= RESOURCE_IDS_PAGE_ATTEMPTS) throw error;
        log.warn(
          { tenantId, page: pages, attempt, error: describeError(error) },
          'Resource id page failed; retrying',
        );
        await deps.sleep(RETRY_PAUSE_MS * attempt);
      }
    }
    if (!Array.isArray(page.items)) {
      throw new Error('Resource id page has no items');
    }
    for (const item of page.items) entries.push(toResourceSitemapEntry(item));
    if (!page.nextCursor) return { entries, pages };
    if (seen.has(page.nextCursor)) {
      throw new Error('Resource id listing repeated a cursor');
    }
    seen.add(page.nextCursor);
    cursor = page.nextCursor;
  }
  throw new Error(`Resource id listing passed ${MAX_PAGES} pages`);
}

const parse = <T>(value: string | null): T | null => {
  if (!value) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
};

/**
 * The ids per file of the published list, so resources keep their files. A
 * file that is gone counts as empty: its ids are placed as new ones.
 */
async function readPublished(
  tenantId: string,
  store: ResourceSitemapStore,
): Promise<{
  manifest: ResourceSitemapManifest | null;
  ids: string[][] | null;
}> {
  const manifest = parse<ResourceSitemapManifest>(
    await store.get(manifestKey(tenantId)),
  );
  if (!manifest?.files?.length) return { manifest, ids: null };
  const ids = await Promise.all(
    manifest.files.map(async (_, i) => {
      const file = parse<ResourceSitemapEntry[]>(
        await store.get(fileKey(tenantId, manifest.version, i + 1)),
      );
      return (file ?? []).map(([id]) => id);
    }),
  );
  return { manifest, ids };
}

export type TenantRefresh = {
  resources: number;
  files: number;
  pages: number;
  /** False when the list is the same as the published one (TTLs refreshed). */
  changed: boolean;
};

/**
 * Lists the tenant's ids, keeps each published resource in its file, and
 * publishes the files and then the manifest in one Redis transaction, so the
 * routes switch to the new version at once. Throws (publishing nothing, the
 * previous list stays live) when the listing or the write fails.
 */
export async function refreshTenantResourceSitemap(
  tenantId: string,
  deps: ResourceSitemapDeps,
): Promise<TenantRefresh> {
  const started = Date.now();
  const { entries, pages } = await listTenantResourceIds(tenantId, deps);
  const published = await readPublished(tenantId, deps.store);
  const files = assignResourceSitemapFiles(entries, published.ids);
  const manifest = resourceSitemapManifest(files, deps.now().toISOString());
  const previous = published.manifest;
  const changed = previous?.version !== manifest.version;

  await deps.store.setAtomically(
    [
      ...files.map((file, i) => ({
        key: fileKey(tenantId, manifest.version, i + 1),
        value: JSON.stringify(file),
        ttl: RESOURCE_SITEMAP_TTL,
      })),
      // Last, so a reader never sees a manifest whose files are missing.
      {
        key: manifestKey(tenantId),
        value: JSON.stringify(manifest),
        ttl: RESOURCE_SITEMAP_TTL,
      },
    ],
    changed && previous
      ? previous.files.map((_, i) => ({
          key: fileKey(tenantId, previous.version, i + 1),
          ttl: REPLACED_VERSION_TTL,
        }))
      : [],
  );

  const result = {
    resources: manifest.total,
    files: files.length,
    pages,
    changed,
  };
  log.info(
    {
      tenantId,
      version: manifest.version,
      ...result,
      durationMs: Date.now() - started,
    },
    'Resource sitemap published',
  );
  return result;
}

export type ResourceSitemapSummary = {
  tenants: number;
  published: number;
  unchanged: number;
  failed: number;
  resources: number;
};

/**
 * The tenants one after another. A tenant that fails is logged and keeps its
 * previous list; the run goes on.
 */
export async function refreshTenantsResourceSitemaps(
  tenantIds: readonly string[],
  deps: ResourceSitemapDeps,
): Promise<ResourceSitemapSummary> {
  const summary: ResourceSitemapSummary = {
    tenants: tenantIds.length,
    published: 0,
    unchanged: 0,
    failed: 0,
    resources: 0,
  };
  for (const id of tenantIds) {
    const started = Date.now();
    try {
      const result = await refreshTenantResourceSitemap(id, deps);
      if (result.changed) summary.published++;
      else summary.unchanged++;
      summary.resources += result.resources;
    } catch (error) {
      summary.failed++;
      log.error(
        {
          err: error instanceof Error ? error : undefined,
          error: describeError(error),
          tenantId: id,
          durationMs: Date.now() - started,
        },
        'Resource sitemap failed for tenant; previous list kept',
      );
    }
  }
  log.info(summary, 'Resource sitemap run done');
  return summary;
}
