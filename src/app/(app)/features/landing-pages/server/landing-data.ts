import { cache } from 'react';

import { cacheService } from '@/cacheService';
import {
  getLandingPagesVersion,
  getLandingSearchMap as loadLandingSearchMap,
  listLandingSitemap,
  listLandingTopicSlugs,
  resolveLandingPage,
} from '@/lib/cms/landing-pages';
import { createLogger } from '@/lib/logger';
import { createLastKnown } from '@/utilities/lastKnown';
import {
  ONE_DAY,
  ONE_MINUTE,
  stableHash,
  withCache,
} from '@/utilities/withCache';

import type { LandingSearchMap } from '../lib/searchMap';
import { SLUG_PATTERN } from '../lib/slugs';
import type {
  LandingResolution,
  LandingSitemap,
  LandingTopicSlugs,
} from '../lib/types';

const log = createLogger('landing-data');

/**
 * The last version the CMS answered. When the CMS is down, pages already in
 * Redis (their keys carry the version) keep working with it. Kept as long as
 * those entries.
 */
const withLastKnownVersion = createLastKnown({
  store: {
    get: (key) => cacheService.get(key),
    set: (key, value) => cacheService.set(key, value, ONE_DAY),
  },
  onFallback: (key, error) =>
    log.warn(
      { err: error, key },
      'Landing pages version lookup failed; using the last known version',
    ),
});

/**
 * Landing-page data for the public app, cached (docs/landing-pages.md,
 * "Caching"). The version changes on any change to the tenant's topics,
 * pages or URLs; it is read from memory for a minute, and every other key
 * includes it, so an edit reaches the pages within a minute.
 */

export const getLandingVersion = cache(
  async (tenantId: string): Promise<string> =>
    (await withCache(
      `landing_version:${tenantId}`,
      // A fallback is kept for the same minute, so a CMS that is down is
      // asked once a minute per instance, not on every request.
      () =>
        withLastKnownVersion(`landing_version_last:${tenantId}`, () =>
          getLandingPagesVersion(tenantId),
        ),
      { redis: false, memory: true, ttl: ONE_MINUTE },
    )) ?? 'unknown',
);

/** Locale → the topic slugs the tenant's addresses ever had → topic id. */
export const getLandingTopicSlugs = cache(
  async (tenantId: string): Promise<LandingTopicSlugs> => {
    const version = await getLandingVersion(tenantId);
    return (
      (await withCache(
        `landing_topic_slugs:${tenantId}:${stableHash({ version })}`,
        () => listLandingTopicSlugs(tenantId),
        { redis: true, memory: true, ttl: ONE_DAY },
      )) ?? {}
    );
  },
);

/**
 * Whether `topic/place` could be a landing page of the tenant: both segments
 * slugs, and the topic one an address of the tenant ever had in any locale
 * (another locale's address redirects to the locale's own).
 * A path that fails is not found without a lookup or a cache entry of its
 * own, so made-up paths (bots, typos) cost one shared, cached list.
 */
export async function couldBeLandingPath(
  tenantId: string,
  topic: string,
  place: string,
): Promise<boolean> {
  if (!SLUG_PATTERN.test(topic) || !SLUG_PATTERN.test(place)) return false;
  const slugs = await getLandingTopicSlugs(tenantId);
  return Object.values(slugs).some((bySlug) => topic in bySlug);
}

/** What `topic/place` answers for the tenant in the locale. */
export const getLandingResolution = cache(
  async (
    tenantId: string,
    locale: string,
    path: string,
  ): Promise<LandingResolution> => {
    const version = await getLandingVersion(tenantId);
    const resolution = await withCache(
      `landing_page:${tenantId}:${locale}:${stableHash({ version, path })}`,
      () => resolveLandingPage(tenantId, locale, path),
      { redis: true, memory: true, ttl: ONE_DAY },
    );
    return resolution ?? { kind: 'not-found' };
  },
);

/** Every live page with its paths per locale (the hub, the sitemaps). */
export const getLandingSitemap = cache(
  async (tenantId: string): Promise<LandingSitemap> => {
    const version = await getLandingVersion(tenantId);
    const sitemap = await withCache(
      `landing_sitemap:${tenantId}:${stableHash({ version })}`,
      () => listLandingSitemap(tenantId),
      { redis: true, memory: true, ttl: ONE_DAY },
    );
    return sitemap ?? { topics: {}, entries: [] };
  },
);

/** Topics by codes and places by region id, for `/search` pages. */
export const getLandingSearchMap = cache(
  async (
    tenantId: string,
    locale: string,
  ): Promise<LandingSearchMap | null> => {
    const version = await getLandingVersion(tenantId);
    return withCache(
      `landing_search_map:${tenantId}:${locale}:${stableHash({ version })}`,
      () => loadLandingSearchMap(tenantId, locale),
      { redis: true, memory: true, ttl: ONE_DAY },
    );
  },
);
