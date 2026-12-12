import { lazy } from './meter';

/**
 * `withCache` metrics, per cache feature (the key up to its first `:`, e.g.
 * `search_results`). Labels are the feature name and fixed enums only: never
 * a key, tenant or anything from a request.
 */

/**
 * How a `withCache` call was served: from this instance's memory, from
 * Redis, fetched after a miss, or fetched on purpose to rewrite the value
 * (warm-up jobs).
 */
export type CacheOutcome = 'memory' | 'redis' | 'miss' | 'refresh';

const instruments = lazy((meter) => ({
  requests: meter.createCounter('norse.cache.requests', {
    description: 'withCache calls by feature and how they were served',
  }),
  writes: meter.createCounter('norse.cache.writes', {
    description: 'Values written to Redis by feature, and whether gzipped',
  }),
  writtenBytes: meter.createCounter('norse.cache.written_bytes', {
    description: 'Bytes written to Redis (after compression) by feature',
    unit: 'By',
  }),
}));

/** Counts one `withCache` call. Never throws. */
export function recordCacheRequest(
  feature: string,
  outcome: CacheOutcome,
): void {
  try {
    instruments().requests.add(1, { feature, outcome });
  } catch {
    // Telemetry must never break the cache.
  }
}

/** Counts one Redis write and its stored size. Never throws. */
export function recordCacheWrite(
  feature: string,
  bytes: number,
  compressed: boolean,
): void {
  try {
    const attributes = { feature, compressed: compressed ? 'true' : 'false' };
    instruments().writes.add(1, attributes);
    instruments().writtenBytes.add(bytes, attributes);
  } catch {
    // Telemetry must never break the cache.
  }
}
