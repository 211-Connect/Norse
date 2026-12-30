/**
 * Title, description and canonical of a `/search` page (docs/seo.md, "Search
 * pages"). Nothing here uses the URL's `query_label`, `location` or query
 * text: anyone can write those, and spam links do. Pure.
 */
import {
  type LandingSearchMap,
  codeSetKey,
  landingPathForSearch,
} from '@/app/(app)/features/landing-pages/lib/searchMap';
import {
  type RawParams,
  isRefinedRequest,
  requestedPage,
} from '@/app/(app)/features/landing-pages/lib/search';
import { localizedLandingHref } from '@/app/(app)/features/landing-pages/lib/slugs';
import type { SearchIntent } from '@/app/(app)/features/search/intent';
import { isEverywhereLocation } from '@/app/(app)/shared/lib/search-utils';
import type { AppConfig } from '@/types/appConfig';
import { isRegionId } from '@/types/areaSearch';

/** Most taxonomy names a title joins when the tenant has no name of its own. */
export const MAX_TITLE_CODES = 3;

/**
 * The tenant's own name for exactly these codes: its landing topic, else a
 * topic card's subtopic, else a search suggestion.
 */
export function configuredTopicName(
  codes: readonly string[],
  map: LandingSearchMap | null,
  appConfig: Pick<AppConfig, 'topics' | 'suggestions'>,
): string | null {
  const key = codeSetKey(codes);
  if (!key) return null;
  const landing = map?.topics[key]?.name;
  if (landing) return landing;
  for (const card of appConfig.topics.list) {
    for (const subtopic of card.subtopics) {
      if (
        subtopic.queryType === 'taxonomy' &&
        subtopic.name &&
        codeSetKey(subtopic.query ?? '') === key
      ) {
        return subtopic.name;
      }
    }
  }
  return (
    appConfig.suggestions.find(
      ({ value, taxonomies }) => value && codeSetKey(taxonomies ?? '') === key,
    )?.value ?? null
  );
}

/** Taxonomy names as one topic, or null when any is unknown or there are too many. */
export function joinTaxonomyNames(
  names: readonly (string | null)[],
): string | null {
  return names.length > 0 &&
    names.length <= MAX_TITLE_CODES &&
    names.every(Boolean)
    ? names.join(', ')
    : null;
}

export type SearchSeoStrings = {
  /** `{topic} in {location}`. */
  topicInPlace: string;
  topicInPlaceDescription: string;
  topicDescription: string;
  results: string;
  resultsInPlace: string;
};

/**
 * @returns `description` null when the search has no topic: the page keeps
 *   the tenant's own.
 */
export function searchSeoTexts({
  topic,
  place,
  brand,
  strings,
}: {
  topic: string | null;
  place: string | null;
  brand: string;
  strings: SearchSeoStrings;
}): { heading: string; title: string; description: string | null } {
  const fill = (text: string) =>
    text.replace(
      /\{(topic|location|name)\}/g,
      (_, tag: string) => ({ topic, location: place, name: brand })[tag] ?? '',
    );
  const heading = topic
    ? place
      ? fill(strings.topicInPlace)
      : topic
    : fill(place ? strings.resultsInPlace : strings.results);
  return {
    heading,
    title: [heading, brand].filter(Boolean).join(' | '),
    description: topic
      ? fill(place ? strings.topicInPlaceDescription : strings.topicDescription)
      : null,
  };
}

/** Whether the search is narrowed by something no landing page has. */
function isNarrowed(intent: SearchIntent): boolean {
  return (
    (intent.organizationId.stated && intent.organizationId.value !== '') ||
    intent.needs.stated ||
    intent.passedNeeds.stated ||
    intent.notNeeded.stated ||
    intent.unanswered.stated ||
    intent.urgency.stated ||
    intent.other.stated
  );
}

/** The region the search runs in, `null` for the whole tenant, `undefined` for a point. */
export function searchedRegion(
  intent: SearchIntent,
): string | null | undefined {
  const region = intent.region.stated ? intent.region.value.trim() : '';
  if (isRegionId(region)) return region;
  const location = intent.location.stated ? intent.location.value.trim() : '';
  if (location && !isEverywhereLocation(location)) return undefined;
  return intent.coords.stated ? undefined : null;
}

/**
 * The landing page this search is the same as, as a site path, or null.
 * Like the landing page's own canonical: a refined search points to the
 * plain page, an unrefined page 2 to its page 2.
 */
export function landingCanonicalPath({
  map,
  codes,
  intent,
  rawParams,
  locale,
  defaultLocale,
}: {
  map: LandingSearchMap;
  codes: readonly string[];
  intent: SearchIntent;
  rawParams: RawParams;
  locale: string;
  defaultLocale: string;
}): string | null {
  const region = searchedRegion(intent);
  if (region === undefined || isNarrowed(intent)) return null;
  const path = landingPathForSearch(map, codes, region);
  if (!path) return null;
  const page = isRefinedRequest(rawParams) ? 1 : requestedPage(rawParams);
  const href = localizedLandingHref(path, locale, defaultLocale);
  return page > 1 ? `${href}?page=${page}` : href;
}
