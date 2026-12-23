import { createHash, randomUUID } from 'crypto';
import { LRUCache } from 'lru-cache';

import { cacheService } from '@/cacheService';
import { createLogger } from '@/lib/logger';
import { recordCacheRequest, recordCacheWrite } from '@/lib/telemetry/cache';
import {
  compressForCache,
  decompressFromCache,
} from '@/utilities/cacheCompression';
import { createSingleFlight } from '@/utilities/singleFlight';

const log = createLogger('withCache');

export type Seconds = number;
export const ONE_MINUTE: Seconds = 60;
const FIFTEEN_MINUTES: Seconds = 15 * ONE_MINUTE;
export const ONE_HOUR: Seconds = 60 * ONE_MINUTE;
export const ONE_DAY: Seconds = 24 * ONE_HOUR;
export const ONE_WEEK: Seconds = 7 * ONE_DAY;
export const ONE_MONTH: Seconds = 30 * ONE_DAY;

type Domain = string;
type Locale = string;
type TenantId = string;
type Hash = string;

export type CacheKey =
  | `tenant:${Domain | TenantId}`
  | `tenant_basic_config:${Domain}`
  | `tenant_api_key:${TenantId}`
  | `resource_directory:${Domain}:${Locale}`
  | `app_config:${Domain}:${Locale}`
  | `search_results:${TenantId}:${Locale}:${Hash}`
  | `search_pins:${TenantId}:${Locale}:${Hash}`
  | `forward_geocode:${Hash}`
  | `reverse_geocode:${Hash}`
  | `region_area:${string}`
  | `state_regions:${string}`
  | `search_config:${TenantId}:${Locale}`
  | `search_suggestions:${TenantId}:${Locale}:${Hash}`
  | `orchestration_config:${TenantId}`
  | `landing_version:${TenantId}`
  | `landing_page:${TenantId}:${Locale}:${Hash}`
  | `landing_sitemap:${TenantId}:${Hash}`
  | `landing_topic_slugs:${TenantId}:${Hash}`
  | `landing_nearby:${TenantId}:${Locale}:${Hash}`
  | `landing_search_map:${TenantId}:${Locale}:${Hash}`
  | `taxonomy_names:${TenantId}:${Locale}:${Hash}`
  | `region_name:${string}`
  | `guides:${TenantId}:${Locale}`
  | `guide_template:${TenantId}:${Locale}:${number}`
  | `guide_content:v2:${TenantId}:${Locale}:${Hash}`
  | `guide_page:${TenantId}:${Locale}:${Hash}`
  | `guide_ready:${TenantId}`
  | `guide_area_lookup:${TenantId}`
  | `resource_sitemap:${TenantId}`
  | `resource_sitemap_file:${TenantId}:${Hash}:${number}`;

export type CacheConfig = {
  redis?: boolean;
  /**
   * Write a fetched value to Redis; default: same as `redis`. `redis: true,
   * redisWrite: false` reads Redis but never fills it, for values that are
   * rarely asked for twice but may have been written by someone else (a
   * search the landing-page warm-up stored).
   */
  redisWrite?: boolean;
  memory?: boolean;
  /** Redis lifetime; a function decides it from the fetched value. */
  ttl?: Seconds | ((value: unknown) => Seconds);
  /**
   * Skip the reads and fetch: the value is written again with a fresh TTL.
   * For jobs that keep keys warm (the landing-pages warm-up), never for
   * request paths.
   */
  refresh?: boolean;
};

const DEFAULT_CACHE_CONFIG: CacheConfig = {
  redis: true,
  memory: false,
  ttl: FIFTEEN_MINUTES,
};

/** The part of a key before the first `:`, e.g. `search_results`. */
export type CacheFeature = CacheKey extends `${infer Feature}:${string}`
  ? Feature
  : never;

type MemoryLimit = {
  /** Most entries kept. */
  maxEntries: number;
  /** Most bytes kept, counted as the length of the serialized value. */
  maxBytes: number;
  /** How long a value stays in memory; default `MEMORY_TTL_SECONDS`. */
  ttlSeconds?: Seconds;
};

const MB = 1024 * 1024;

/**
 * One in-memory LRU per feature, each with its own entry and size budget,
 * so a burst of one kind of value (e.g. search results) can never evict
 * another (e.g. tenant configs), and big values (area shapes) can't grow the
 * heap without bound. Worst case for all of them together: about 150 MB per
 * instance. A feature not listed gets `DEFAULT_MEMORY_LIMIT`.
 */
export const MEMORY_CACHE_LIMITS: Partial<Record<CacheFeature, MemoryLimit>> = {
  tenant: { maxEntries: 256, maxBytes: 16 * MB },
  tenant_basic_config: { maxEntries: 256, maxBytes: 4 * MB },
  resource_directory: { maxEntries: 256, maxBytes: 16 * MB },
  app_config: { maxEntries: 256, maxBytes: 16 * MB },
  search_config: { maxEntries: 256, maxBytes: 16 * MB },
  search_suggestions: { maxEntries: 1024, maxBytes: 64 * MB },
  region_area: { maxEntries: 2048, maxBytes: 64 * MB },
  // Landing pages (docs/landing-pages.md, "Caching"): the version is read on
  // every page view, the resolved page and the page list are keyed by it.
  landing_version: { maxEntries: 256, maxBytes: 1 * MB },
  landing_page: { maxEntries: 4096, maxBytes: 32 * MB },
  landing_sitemap: { maxEntries: 64, maxBytes: 64 * MB },
  landing_topic_slugs: { maxEntries: 256, maxBytes: 4 * MB },
  // One topic's live pages in one state with their paths in one locale (the
  // "other regions" links), shared by every page of that topic and state.
  landing_nearby: { maxEntries: 512, maxBytes: 32 * MB },
  // Titles and canonicals of `/search` pages (docs/seo.md, "Search pages").
  landing_search_map: { maxEntries: 512, maxBytes: 16 * MB },
  taxonomy_names: { maxEntries: 2048, maxBytes: 1 * MB },
  region_name: { maxEntries: 2048, maxBytes: 1 * MB },
  // Printable guides (docs/guides.md): read on every home and Guides page
  // view of a tenant with guides on; cleared on save. Made guides
  // (`guide_content`) are Redis only.
  guides: { maxEntries: 512, maxBytes: 8 * MB },
  guide_template: { maxEntries: 512, maxBytes: 4 * MB },
  // A guide page's places (about 10–40 KB), read on every guide page view;
  // keyed by the guide's searches, so it never goes stale in memory.
  guide_page: {
    maxEntries: 512,
    maxBytes: 32 * MB,
    ttlSeconds: FIFTEEN_MINUTES,
  },
  // Written by the ready-made job, read by the home and Guides pages.
  guide_ready: { maxEntries: 256, maxBytes: 4 * MB },
  // A state's counties and cities (about 50 KB for Washington).
  guide_area_lookup: { maxEntries: 256, maxBytes: 16 * MB },
  // Resource sitemap (docs/resource-sitemap.md): the manifest says which
  // version is live; a file (up to 10,000 ids, about 0.6 MB) never changes
  // under its version, so it may stay longer.
  resource_sitemap: { maxEntries: 256, maxBytes: 1 * MB },
  resource_sitemap_file: {
    maxEntries: 64,
    maxBytes: 32 * MB,
    ttlSeconds: FIFTEEN_MINUTES,
  },
};

const DEFAULT_MEMORY_LIMIT: MemoryLimit = { maxEntries: 500, maxBytes: 4 * MB };

/**
 * It's not possible to invalidate the memory cache on all instances, so by
 * default it keeps values for a short time to limit stale data.
 */
const MEMORY_TTL_SECONDS: Seconds = ONE_MINUTE;

const memoryCaches = new Map<string, LRUCache<CacheKey, string>>();

function createMemoryCache({
  maxEntries,
  maxBytes,
  ttlSeconds = MEMORY_TTL_SECONDS,
}: MemoryLimit): LRUCache<CacheKey, string> {
  return new LRUCache<CacheKey, string>({
    max: maxEntries,
    maxSize: maxBytes,
    // A single value may use at most a quarter of its feature's budget, so
    // one huge value can't flush everything else; a bigger one isn't kept.
    maxEntrySize: Math.max(1, Math.floor(maxBytes / 4)),
    sizeCalculation: (value) => Math.max(1, value.length),
    ttl: ttlSeconds * 1000,
    // Only reset the TTL on set, not on get/has, so a long-running instance
    // never keeps stale data indefinitely.
    noUpdateTTL: true,
  });
}

export function cacheFeatureOf(key: CacheKey): string {
  const separator = key.indexOf(':');
  return separator === -1 ? key : key.slice(0, separator);
}

/** The memory cache of the feature `key` belongs to, created on first use. */
function memoryCacheFor(key: CacheKey): LRUCache<CacheKey, string> {
  const feature = cacheFeatureOf(key);
  let cache = memoryCaches.get(feature);
  if (!cache) {
    cache = createMemoryCache(
      MEMORY_CACHE_LIMITS[feature as CacheFeature] ?? DEFAULT_MEMORY_LIMIT,
    );
    memoryCaches.set(feature, cache);
  }
  return cache;
}

/** Clears every feature's memory cache on this instance. */
export const clearMemoryCache = () => {
  for (const cache of memoryCaches.values()) cache.clear();
};

/** Entries and bytes per feature on this instance (tests, diagnostics). */
export function memoryCacheStats(): Record<
  string,
  { entries: number; bytes: number }
> {
  return Object.fromEntries(
    [...memoryCaches].map(([feature, cache]) => [
      feature,
      { entries: cache.size, bytes: cache.calculatedSize },
    ]),
  );
}

/**
 * Upper bound on how long concurrent misses wait on one shared fetch. Past
 * this a caller starts its own fetch, so a hung upstream call cannot block a
 * key for the life of the process.
 */
const IN_FLIGHT_MAX_AGE_MS = 30_000;

/** One upstream fetch per cache key per process, shared by concurrent misses. */
const fetchInFlight = createSingleFlight<CacheKey>(IN_FLIGHT_MAX_AGE_MS);

export const withCache = async <T>(
  key: CacheKey,
  fetchFunction: () => Promise<T>,
  config: CacheConfig = DEFAULT_CACHE_CONFIG,
  shouldCache: (value: T) => boolean = () => true,
  /**
   * Reports, exactly once per call, whether memory or Redis served the value
   * without calling `fetchFunction` (`hit` true) or the value had to be fetched
   * (`hit` false). On a fetch, `shared` is true when this call joined another
   * caller's fetch of the same key already in flight instead of starting its
   * own: its value is that caller's, and so is whatever the fetch recorded
   * upstream (a Norse-API search event, for one). Optional: existing callers
   * behave unchanged.
   */
  onResult?: (hit: boolean, shared: boolean) => void,
): Promise<T | null> => {
  const {
    redis = DEFAULT_CACHE_CONFIG.redis,
    memory = DEFAULT_CACHE_CONFIG.memory,
    refresh = false,
  } = config;
  const redisWrite = config.redisWrite ?? redis;
  const feature = cacheFeatureOf(key);

  // Telemetry must never break the cache.
  const report = (hit: boolean, shared = false) => {
    try {
      onResult?.(hit, shared);
    } catch {
      // ignore: a caller's observer is not allowed to fail the read
    }
  };

  if (memory && !refresh) {
    try {
      const memCachedValue = memoryCacheFor(key).get(key);
      if (memCachedValue !== undefined) {
        try {
          const parsed = JSON.parse(memCachedValue);
          recordCacheRequest(feature, 'memory');
          report(true);
          return parsed;
        } catch (parseError) {
          log.error(
            { err: parseError, key },
            'Failed to parse memory cached value; evicting key',
          );
          memoryCacheFor(key).delete(key);
        }
      }
    } catch (error) {
      log.error({ err: error, key }, 'Error reading from memory cache');
    }
  }

  if (redis && !refresh) {
    try {
      const stored = await cacheService.getBuffer(key);
      const cachedValue = stored ? await decompressFromCache(stored) : null;
      if (cachedValue) {
        try {
          const parsed = JSON.parse(cachedValue);
          if (memory) {
            try {
              memoryCacheFor(key).set(key, cachedValue);
            } catch (error) {
              log.error({ err: error, key }, 'Error writing to memory cache');
            }
          }
          recordCacheRequest(feature, 'redis');
          report(true);
          return parsed;
        } catch (parseError) {
          log.error(
            { err: parseError, key },
            'Failed to parse Redis cached value; evicting key',
          );
          await cacheService.del(key);
        }
      }
    } catch (error) {
      log.error({ err: error, key }, 'Error reading from Redis cache');
    }
  }

  // Concurrent misses for the same key share one fetch. The cache writes
  // happen inside it, so a caller arriving after it settles hits the cache.
  const { promise, shared } = fetchInFlight(key, async () => {
    const value = await fetchFunction();
    if (value == null) return { value, serialized: null };

    // Serialized before any caller sees `value`, so joiners get a clean copy
    // even if the first caller mutates its result.
    const serialized = JSON.stringify(value);

    if (shouldCache(value)) {
      if (redisWrite) {
        try {
          const { value: stored, compressed } =
            await compressForCache(serialized);
          const ttl =
            typeof config.ttl === 'function' ? config.ttl(value) : config.ttl;
          await cacheService.set(key, stored, ttl ?? FIFTEEN_MINUTES);
          recordCacheWrite(feature, stored.length, compressed);
        } catch (error) {
          log.error({ err: error, key }, 'Error writing to Redis cache');
        }
      }

      if (memory) {
        try {
          memoryCacheFor(key).set(key, serialized);
        } catch (error) {
          log.error({ err: error, key }, 'Error writing to memory cache');
        }
      }
    }

    return { value, serialized };
  });

  recordCacheRequest(feature, refresh ? 'refresh' : 'miss');

  let result: Awaited<typeof promise>;
  try {
    result = await promise;
  } catch (error) {
    // The origin failed: still one report per call, then let the failure
    // propagate. `false` = the value was not served from cache.
    report(false, shared);
    throw error;
  }
  report(false, shared);
  // The caller that started the fetch keeps the original; joiners get their
  // own copy, like a cache hit.
  if (!shared || result.serialized === null) return result.value;
  return JSON.parse(result.serialized) as T;
};

/**
 * Stable SHA-256 hash of arbitrary data for use as a Redis cache key segment.
 * Sorts object keys before serializing so key insertion order doesn't affect the hash.
 */
export function stableHash(value: unknown): string {
  try {
    const stable =
      JSON.stringify(value, (_, v) =>
        v && typeof v === 'object' && !Array.isArray(v)
          ? Object.fromEntries(
              Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
            )
          : v,
      ) ?? 'null';
    return createHash('sha256').update(stable).digest('hex');
  } catch (error) {
    log.error({ err: error, value }, 'Error hashing value for cache key');
    return randomUUID();
  }
}
