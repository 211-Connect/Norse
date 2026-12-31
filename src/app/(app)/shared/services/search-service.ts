// Server-only. Not a `'use server'` module, which would make every export a public endpoint
// (docs/public-endpoint-protection.md).
import qs from 'qs';
import { v7 as uuidv7 } from 'uuid';

import { createLogger } from '@/lib/logger';
import { recordSearch } from '@/lib/telemetry/search';
import { SearchEngine } from '@/types/appConfig';
import type { RadiusMatch, Unlocated } from '@/types/areaSearch';
import {
  FiltersMap,
  SearchApiResponse,
  SearchFacet,
  SearchHit,
} from '@/types/search';
import {
  ONE_HOUR,
  type Seconds,
  stableHash,
  withCache,
} from '@/utilities/withCache';
import { ensureUrlProtocol } from '@/utils';
import {
  normalizeUuidV7,
  recordSearchCacheHit,
} from '@/lib/analytics-events/search-cache-hit';

import { API_URL } from '../lib/constants';
import { FetchError } from '../lib/fetchError';
import { fetchWrapper } from '../lib/fetchWrapper';
import { toSearchParams } from '../lib/search-params';
import { formatAddressForDisplay } from '../lib/utils';
import { ResultType } from '../store/results';
import { SortOption } from '../utils/getSortOption';
import { transformFacetsToArray } from '../utils/toFacetsWithTranslation';
import { toResultTaxonomies } from '../utils/toResultTaxonomies';
import { getApiHeaders } from '@/lib/api';
import { analyticsContextHeaders } from '@/lib/analytics-context/context-headers';
import { isCacheableSearch } from '../lib/common-search';
import { userCoordsHeaders } from '@/lib/analytics-context/context-headers';
import {
  type RefinementNavFrom,
  searchNavHeaders,
} from '../lib/nav-from/nav-from';

const log = createLogger('search');

export type FindResourcesQuery = {
  query?: string;
  queryLabel?: string;
  queryType?: string;
  organizationId?: string;
  taxonomy?: string[];
  location?: string;
  coordinates?: number[];
  /** A Region id: search this area as its shape (docs/area-search.md). */
  region?: string;
  /** Tenant settings sent with an area search; set by the page from AppConfig. */
  radiusMatch?: RadiusMatch;
  unlocated?: Unlocated;
  /** Miles: a radius around `coordinates`, or past the outline of `region`. */
  distance?: string;
  filters?: Record<string, string[]>;
  sort?: SortOption;
  age?: number;
  needs?: string[];
  passedNeeds?: string[];
  notNeeded?: string[];
  unanswered?: string[];
  urgency?: string;
  other?: string;
};

type SearchResult = {
  results: Record<string, unknown>[];
  totalResults: number;
  page: number;
  filters: FiltersMap;
  /**
   * The search these results came from: Norse-API's `x-search-id` (stored with the cached results), or on
   * a Norse cache hit the new id Norse made for this showing. Absent when unknown.
   */
  searchId?: string;
};

/**
 * Extract total results count from search response
 */
function extractTotalResults(data: SearchApiResponse): number {
  return typeof data?.search?.hits?.total !== 'number'
    ? (data?.search?.hits?.total?.value ?? 0)
    : (data?.search?.hits?.total ?? 0);
}

/**
 * Transform search hits into result objects
 */
function transformSearchHits(
  hits: SearchHit[],
  locale: string,
  facetDefinitions: Record<string, { en: string; [key: string]: string }>,
): Record<string, unknown>[] {
  if (!Array.isArray(hits)) return [];

  return hits.map((hit: any) => {
    const physicalAddress = hit._source?.location?.physical_address;
    const mainAddress = formatAddressForDisplay(physicalAddress) ?? '';

    const transformedFacets = transformFacetsToArray(
      hit?._source?.facets,
      facetDefinitions,
      locale,
    );

    const responseData: ResultType = {
      _id: hit._id,
      id: hit?._source?.service_at_location_id ?? null,
      alert: hit?._source?.service?.alert ?? null,
      alertStartDate: hit?._source?.service?.alert_start_date ?? null,
      priority: hit?._source?.priority,
      serviceName: hit?._source?.service?.name ?? null,
      attribution: hit?._source?.attribution ?? null,
      name: hit?._source?.name ?? null,
      locationName: hit?._source?.location?.name ?? null,
      organizationAlternateName:
        hit?._source?.organization?.alternate_name ?? null,
      summary: hit?._source?.service?.summary ?? null,
      description: hit?._source?.service?.description ?? null,
      phone: hit?._source?.phone ?? null,
      website: ensureUrlProtocol(hit?._source?.url),
      address: mainAddress,
      location: hit?._source?.location?.point ?? null,
      taxonomies: toResultTaxonomies(hit?._source?.taxonomies),
      eligibility: hit?._source?.service?.eligibility ?? null,
      applicationProcess: hit?._source?.service?.application_process ?? null,
      hours: hit?._source?.schedule ?? null,
      attributeValues: hit?._source?.attribute_values ?? null,
      facets: transformedFacets.length > 0 ? transformedFacets : null,
    };

    return Object.fromEntries(
      Object.entries(responseData).filter(([_, value]) => value != null),
    );
  });
}

function extractFilters(data: SearchApiResponse, _locale: string): FiltersMap {
  const facets: SearchFacet[] = data?.facets ?? [];
  return Object.fromEntries(
    facets
      .filter((f) => f.values.length > 0)
      .map((f) => [
        f.key,
        {
          name: f.name.locale,
          buckets: f.values.map((v) => ({
            key: v.en,
            display: v.locale,
            doc_count: v.doc_count,
          })),
        },
      ]),
  );
}

/**
 * Create empty search result
 */
function createEmptyResult(page: number): SearchResult {
  return {
    results: [],
    totalResults: 0,
    page,
    filters: {},
  };
}

type FindResourcesOriginArgs = {
  query: FindResourcesQuery;
  locale: string;
  page: number;
  limit?: number;
  tenantId: string;
  searchEngine: SearchEngine;
  navFrom?: RefinementNavFrom;
};

async function findResourcesOrigin({
  query,
  locale,
  page,
  limit,
  tenantId,
  searchEngine,
  navFrom,
}: FindResourcesOriginArgs): Promise<SearchResult> {
  if (isNaN(page)) page = 1;
  if (!limit || isNaN(limit)) limit = 25;

  let data: SearchApiResponse | null | undefined;
  let searchId: string | undefined;
  try {
    const searchString = qs.stringify({
      ...toSearchParams({ query, locale, tenantId, searchEngine }),
      ...(query.queryLabel?.trim() && { query_label: query.queryLabel.trim() }),
      ...(query.location?.trim() && { location: query.location.trim() }),
      ...(query.sort && { sort: query.sort }),
      page,
      limit,
      ...(query.needs?.length && { needs: query.needs.join(',') }),
      ...(query.passedNeeds?.length && {
        passed_needs: query.passedNeeds.join(','),
      }),
      ...(query.notNeeded?.length && {
        not_needed: query.notNeeded.join(','),
      }),
      ...(query.unanswered?.length && {
        unanswered: query.unanswered.join(','),
      }),
      ...(query.urgency && { urgency: query.urgency }),
      ...(query.other?.trim() && { other: query.other.trim() }),
    });

    data = await fetchWrapper(`${API_URL}/search?${searchString}`, {
      headers: {
        ...(await getApiHeaders(tenantId, locale)),
        // Per visitor, so only here on a cache miss: never in the cache key (docs/analytics-context-headers.md).
        ...(await analyticsContextHeaders(tenantId, locale)),
        ...(await userCoordsHeaders()),
        ...searchNavHeaders(navFrom?.searchId, navFrom?.refinementType),
      },
      telemetry: { dependency: 'norse_api', operation: 'search_v1' },
      onResponseHeaders: (headers) => {
        searchId = normalizeUuidV7(headers.get('x-search-id'));
      },
    });
  } catch (err) {
    log.error(
      {
        errName: err instanceof Error ? err.name : typeof err,
        status: err instanceof FetchError ? err.response.status : undefined,
        api: 'v1',
        tenantId,
        page,
        locale,
        limit,
      },
      'Search API error',
    );
    return createEmptyResult(page);
  }

  if (!data || !data.search) {
    log.error(
      { api: 'v1', tenantId, page, locale, limit },
      'Malformed API response from search',
    );
    return createEmptyResult(page);
  }

  const totalResults = extractTotalResults(data);

  const hits = data?.search?.hits?.hits;
  const facetDefinitions = Object.fromEntries(
    (data.facets ?? []).map((f) => [
      f.key,
      { en: f.name.en, [locale]: f.name.locale },
    ]),
  );
  const results = transformSearchHits(hits, locale, facetDefinitions);
  const filters = extractFilters(data, locale);

  return {
    results,
    totalResults,
    page,
    filters,
    ...(searchId && { searchId }),
  };
}

export async function findResources(
  query: FindResourcesQuery,
  locale: string,
  page: number,
  limit: number | undefined,
  tenantId: string,
  searchEngine: SearchEngine,
  options: {
    /** Redis TTL; default 1 h. Landing pages use 24 h. */
    ttl?: Seconds;
    /** Fetch and rewrite the cached value (warm-up jobs only). */
    refresh?: boolean;
    /**
     * A landing page's own search: its first page is written to Redis
     * whatever the topic's query type (`isCacheableSearch`).
     */
    landing?: boolean;
    /** Count the search in the search metrics; off for warm-up jobs. */
    record?: boolean;
    /**
     * Write the result to Redis when it is cacheable (default). The landing
     * count job reads the cache but never writes it.
     */
    cacheWrite?: boolean;
    /**
     * The page change or refinement this search follows (`nav-from`, docs/nav-from.md): sent to
     * Norse-API as `x-parent-request-id` and `x-refinement-type`. Not part of the cache key; on a
     * cache hit or a shared fetch it goes into the `search` event (`cacheHitEvent`).
     */
    navFrom?: RefinementNavFrom;
    /**
     * Post a `search` event when Norse's cache answers, or when the search joined another visitor's
     * identical search in flight (docs/analytics-events.md). Only the search page sets it; `widgetId` is
     * the page URL's.
     */
    cacheHitEvent?: { widgetId?: string };
  } = {},
) {
  const {
    ttl = ONE_HOUR,
    refresh = false,
    record = true,
    cacheWrite = true,
    navFrom,
    landing = false,
    cacheHitEvent,
  } = options;
  let cacheHit = false;
  /** Joined another visitor's identical search already on its way to Norse-API (`withCache` single-flight). */
  let sharedFetch = false;

  /**
   * A cache hit is a new showing of an earlier search, and so is a search that joined another visitor's
   * fetch: Norse-API recorded only that visitor's search. On the search page it gets a new searchId and one
   * `search` event pointing to the search the results came from. With no event (another page, a bot,
   * outside a request, an entry cached before searchIds were stored) they get no searchId: an id no event
   * records would leave clicks pointing to an unknown search, and the stored one belongs to another visitor.
   */
  const showCachedSearch = async ({
    searchId: resultsFromSearchId,
    ...earlier
  }: SearchResult): Promise<SearchResult> => {
    if (!cacheHitEvent) return earlier;
    const searchId = uuidv7();
    const recorded = await recordSearchCacheHit({
      tenantId,
      locale,
      searchId,
      resultsFromSearchId,
      page: earlier.page,
      limit: !limit || Number.isNaN(limit) ? 25 : limit,
      navFrom,
      widgetId: cacheHitEvent.widgetId,
      query,
      searchEngine,
      results: earlier.results,
    });
    return recorded ? { ...earlier, searchId } : earlier;
  };

  const result = await withCache(
    `search_results:${tenantId}:${locale}:${stableHash({ query, page, limit, searchEngine })}`,
    () =>
      findResourcesOrigin({
        query,
        locale,
        page,
        limit,
        tenantId,
        searchEngine,
        navFrom,
      }),
    // Every search reads Redis; only the ones likely to be asked for again
    // are written to it (docs/caching.md). None are kept in memory: a page of
    // results is large and a Redis read of it is cheap.
    {
      redis: true,
      redisWrite:
        cacheWrite && isCacheableSearch(query, page, searchEngine, { landing }),
      memory: false,
      ttl,
      refresh,
    },
    (value) => value.results.length > 0,
    (hit, shared) => {
      cacheHit = hit;
      sharedFetch = shared;
    },
  );

  // Results Norse-API returned to another call: this search is not the one it recorded.
  const servedWithoutOwnCall = cacheHit || sharedFetch;
  const shown =
    servedWithoutOwnCall && result ? await showCachedSearch(result) : result;

  if (!record) return shown;

  // Only the shape of the search is recorded: never the query, location,
  // coordinates, taxonomy or filters (privacy rule 8).
  recordSearch({
    api: 'v1',
    engine: searchEngine,
    page: result?.page ?? (Number.isNaN(page) ? 1 : page),
    limit: !limit || Number.isNaN(limit) ? 25 : limit,
    results: result?.results.length ?? 0,
    totalResults: result?.totalResults ?? 0,
    cacheHit,
    surface: landing ? 'landing' : 'search',
  });

  return shown;
}
