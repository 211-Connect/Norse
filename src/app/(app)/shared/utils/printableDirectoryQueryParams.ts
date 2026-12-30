import qs from 'qs';

import { SearchQueryApiDto } from '@/lib/api/generated/data-contracts';
import { areaDistance, isRegionId } from '@/types/areaSearch';

import { withoutNX } from '../../features/search/v2/v2-contract';

import type { QueryType } from '../lib/search-utils';
import type { FindResourcesQuery } from '../services/search-service';

/**
 * `location` is only the place's name, for the "Go to search results" link;
 * the API ignores it. `organization_id` is in the Norse API's
 * `SearchQueryApiDto` but not yet in the generated SDK: drop it here once
 * `npm run generate:api-sdk` picks it up.
 */
export type QuerySourceParams = SearchQueryApiDto &
  Pick<FindResourcesQuery, 'location'> & {
    organization_id?: string;
    town?: 'off';
    needs?: string;
  };

export const SAVED_PARAM_KEYS = [
  'query',
  'query_type',
  'taxonomy',
  'organization_id',
  'age',
  'filters',
  'coords',
  'region',
  'distance',
  'location',
  'town',
  'needs',
] as const;

/**
 * The search params a query source stores: only the search keys, with
 * empty values dropped. Shared by creating and updating a
 * source so both store the same shape. The search's label is not a param:
 * it is the source's `title`.
 */
export function toQuerySourceParams(
  rawParams: Record<string, unknown>,
): QuerySourceParams {
  const params: Pick<QuerySourceParams, (typeof SAVED_PARAM_KEYS)[number]> = {};
  const {
    age,
    coords,
    region,
    distance,
    location,
    town,
    filters,
    query,
    organization_id,
    query_type,
    taxonomy,
    needs,
  } = rawParams;

  const savedAge = wholeNumber(age);
  if (savedAge !== undefined) {
    params.age = savedAge;
  }

  if (coords) {
    params.coords = String(first(coords));
  }

  // With an area the radius is miles past its outline, capped; "Area
  // only" is stored as 0 so the source overrides the directory's default
  // radius like it overrides its location (docs/area-search.md).
  const area = first(region);
  if (isRegionId(area)) {
    params.region = area;
    params.distance = areaDistance(first(distance) as string | number) ?? 0;
  } else if (params.coords && wholeNumber(distance)) {
    params.distance = wholeNumber(distance);
  }

  if ((params.coords || params.region) && location) {
    params.location = String(first(location));
  }

  if (first(town) === 'off') {
    params.town = 'off';
  }

  if (filters && typeof filters === 'object' && !Array.isArray(filters)) {
    params.filters = filters as SearchQueryApiDto['filters'];
  }

  if (query) {
    params.query = String(first(query));
  }

  if (organization_id) {
    params.organization_id = String(first(organization_id));
  }

  if (query_type) {
    params.query_type = first(query_type) as QueryType;
  }

  if (taxonomy && (typeof taxonomy === 'string' || Array.isArray(taxonomy))) {
    params.taxonomy = taxonomy as string | string[];
  }

  const pickedNeeds = withoutNX(String(first(needs) ?? ''));
  if (pickedNeeds) {
    params.needs = pickedNeeds;
  }

  return params;
}

/**
 * The source keeps its own title while what it searches for (its query,
 * organization or needs) is unchanged, e.g. only filters or location changed,
 * so a title the search page couldn't reproduce isn't replaced by the raw
 * query, such as a taxonomy code.
 */
export function updatedSourceTitle(
  source: { query?: { title?: string | null; params?: object } | null },
  nextQuery: { title?: string; params: object },
): string | undefined {
  const previousParams = (source.query?.params ?? {}) as QuerySourceParams;
  const nextParams = nextQuery.params as QuerySourceParams;
  const keepsTitle =
    Boolean(source.query?.title) &&
    previousParams.query === nextParams.query &&
    previousParams.organization_id === nextParams.organization_id &&
    previousParams.needs === nextParams.needs;

  return keepsTitle ? (source.query?.title ?? undefined) : nextQuery.title;
}

function first(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value;
}

function wholeNumber(value: unknown): number | undefined {
  const text = first(value) ?? '';
  const parsed = Number(text);
  return text !== '' && Number.isInteger(parsed) && parsed >= 0
    ? parsed
    : undefined;
}

export function searchParamsToSave(
  search: string,
  current: { query: string; queryType: string },
): Record<string, unknown> {
  const url = qs.parse(search);
  return {
    ...url,
    query: url.query || current.query,
    query_type: url.query_type || current.queryType,
  };
}
