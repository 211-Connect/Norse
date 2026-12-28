/**
 * Which landing page a `/search` URL is the same search as
 * (docs/seo.md, "Search pages"): the tenant's topics by their taxonomy codes
 * and its places by region id, in one locale. Small enough (about 10 KB for
 * 46 topics and 72 places) to parse on every taxonomy search, unlike the
 * list of pages. Pure.
 */
import { parseCommaSeparatedValues } from '@/app/(app)/shared/utils/parseCommaSeparatedValues';

import type { LandingRegion } from './types';

export type LandingSearchTopic = {
  /** In the map's locale. */
  name: string;
  /** Its slug in the locale; null when it has no live page to point to. */
  slug: string | null;
  /** Regions of `places` where the topic has no listed page. */
  hidden: string[];
};

export type LandingSearchPlace = Pick<
  LandingRegion,
  'type' | 'name' | 'state'
> & { slug: string };

export type LandingSearchMap = {
  /** By `codeSetKey` of the topic's codes. */
  topics: Record<string, LandingSearchTopic>;
  /** By region id. */
  places: Record<string, LandingSearchPlace>;
};

/** A live page, with its current path in the map's locale if it has one. */
export type LandingSearchRow = {
  topicId: string;
  region: LandingRegion;
  placeSlug: string;
  /** False for a page coverage hides (`noindex` or redirected). */
  listed: boolean;
  path: string | null;
};

/** The same key for the same codes in any order or spacing; '' without codes. */
export const codeSetKey = (codes: string | readonly string[]): string =>
  (parseCommaSeparatedValues([codes].flat() as string[]) ?? [])
    .sort()
    .join(',');

/**
 * @param topics The tenant's topics; of two with the same codes the first wins.
 * @param rows Every live page of the tenant.
 */
export function buildLandingSearchMap(
  topics: readonly {
    id: string;
    name: string;
    search: { queryType: string; query: string };
  }[],
  rows: readonly LandingSearchRow[],
): LandingSearchMap {
  const places: LandingSearchMap['places'] = {};
  const rowsByTopic = new Map<string, LandingSearchRow[]>();
  for (const row of rows) {
    const { type, name, state } = row.region;
    places[row.region.id] = { type, name, state, slug: row.placeSlug };
    const own = rowsByTopic.get(row.topicId);
    if (own) own.push(row);
    else rowsByTopic.set(row.topicId, [row]);
  }

  const byCodes: LandingSearchMap['topics'] = {};
  for (const topic of topics) {
    if (topic.search.queryType !== 'taxonomy') continue;
    const key = codeSetKey(topic.search.query);
    if (!key || byCodes[key]) continue;
    const listed = (rowsByTopic.get(topic.id) ?? []).filter(
      (row) => row.listed && row.path,
    );
    const slug = listed[0]?.path?.split('/')[0] ?? null;
    // Only pages at the address the map would build count as shown.
    const shown = new Set(
      listed
        .filter((row) => row.path === `${slug}/${row.placeSlug}`)
        .map((row) => row.region.id),
    );
    byCodes[key] = {
      name: topic.name,
      slug,
      hidden: slug ? Object.keys(places).filter((id) => !shown.has(id)) : [],
    };
  }
  return { topics: byCodes, places };
}

/**
 * The path (no locale prefix) of the indexable landing page for these codes:
 * the topic's page in the region, or its hub without one. Null when there is
 * no such page.
 */
export function landingPathForSearch(
  map: LandingSearchMap,
  codes: readonly string[],
  regionId: string | null,
): string | null {
  const topic = map.topics[codeSetKey(codes)];
  if (!topic?.slug) return null;
  if (!regionId) return topic.slug;
  const place = map.places[regionId];
  if (!place || topic.hidden.includes(regionId)) return null;
  return `${topic.slug}/${place.slug}`;
}
