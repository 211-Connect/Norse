import { SearchEngine } from '@/types/appConfig';

import type { FindResourcesQuery } from '../services/search-service';
import { QueryType, deriveQueryType } from './search-utils';

/**
 * Whether a search result page is written to Redis (docs/caching.md).
 *
 * Most searches are unique (an address, filters, a later page), so a cached
 * value is almost never read again; with the cache full, those values only
 * push out ones that would be. Written:
 *
 * - landing-page searches (`landing`): their first page with no filters,
 *   whatever the topic's query type, since the warm-up job keeps them fresh;
 * - otherwise the first page of a category (taxonomy) search with no filters
 *   or organization, searched everywhere or in a region (an area, not an
 *   address: a location or coordinates without a region are skipped).
 *
 * Text and hybrid searches are never written. Every search still reads
 * Redis, so a search a landing page warmed up is served from it.
 */
export function isCacheableSearch(
  query: FindResourcesQuery,
  page: number,
  searchEngine: SearchEngine,
  { landing = false }: { landing?: boolean } = {},
): boolean {
  if (page !== 1 || hasFilters(query.filters)) return false;
  if (landing) return true;
  return (
    deriveQueryType({
      searchEngine,
      originQueryType: query.queryType,
      query: query.query,
    }) === QueryType.Taxonomy &&
    !query.organizationId &&
    (Boolean(query.region) ||
      (!query.location?.trim() && !query.coordinates?.length))
  );
}

function hasFilters(filters: unknown): boolean {
  if (!filters || typeof filters !== 'object') return false;
  return Object.values(filters).some(
    (values) =>
      (Array.isArray(values) && values.length > 0) ||
      (typeof values === 'string' && values.length > 0),
  );
}
