import { type RegionArea } from '@/app/(app)/shared/services/region-area-service';

import { type RawSearchParams, UNSTATED, rewriteSearchUrl } from '../intent';

/**
 * "Didn't find what you need in {area}? Search all of {parent}." under the
 * results of an area search (docs/area-search.md, "Widening the area").
 * Built on the server: `href` already carries the locale prefix.
 */
export type WidenArea = {
  areaName: string;
  parentName: string;
  href: string;
  /** `search_widen_area`'s properties. */
  event: Record<string, string>;
};

/** `place`, `county`, `zip` or `state`, from a Region id. */
export const regionTypeOf = (id: string) => id.slice(0, id.indexOf(':'));

/** The locale prefix of a path: none in the default locale. */
export const localePrefix = (locale: string, defaultLocale: string) =>
  locale === defaultLocale ? '' : `/${locale}`;

/**
 * The `/search` URL of the same search in the parent area: the query and
 * filters kept, the location and region swapped for the parent's, no coords
 * (an area search needs none), "Area only" and the first page.
 */
export function widenedSearchHref(
  params: RawSearchParams,
  parent: { id: string; name: string },
  basePath: string,
): string {
  return rewriteSearchUrl(
    params,
    (intent) => ({
      ...intent,
      location: { stated: true, value: parent.name },
      region: { stated: true, value: parent.id },
      coords: UNSTATED,
      distance: UNSTATED,
    }),
    { newSearch: true, basePath },
  );
}

/** The link under a `/search` area search's results, or null without a parent. */
export function searchWidenArea({
  params,
  area,
  locale,
  defaultLocale,
}: {
  params: RawSearchParams;
  area: RegionArea | null;
  locale: string;
  defaultLocale: string;
}): WidenArea | null {
  const parent = area?.parent;
  if (!area || !parent) return null;
  return {
    areaName: area.name,
    parentName: parent.name,
    href: widenedSearchHref(
      params,
      parent,
      localePrefix(locale, defaultLocale),
    ),
    event: {
      surface: 'search',
      locale,
      fromRegionId: area.id,
      fromRegionType: regionTypeOf(area.id),
      toRegionId: parent.id,
      toRegionType: parent.type,
    },
  };
}
