import {
  recordSearch,
  recordSearchRequest,
  type SearchObservation,
} from '@/lib/telemetry/search';
import type { SearchEngine } from '@/types/appConfig';

import { isV2Body, totalOf } from './v2-contract';

/** The tenant settings the observation reads (`appConfig.search`). */
export type V2SearchSettings = {
  searchEngine?: SearchEngine;
  resultsLimit?: number;
};

const positiveInt = (value: string | null | undefined): number | undefined => {
  const n = parseInt(value ?? '', 10);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

/**
 * The one record of a v2 search (privacy rule 8): API version, engine, page, page size and counts.
 * Never the query, location, coordinates, taxonomy or filters. A failed call (`body` null or not a
 * v2 body) counts with no results, as v1 does.
 */
export function v2SearchObservation(
  body: unknown,
  params: Pick<URLSearchParams, 'get'>,
  settings?: V2SearchSettings | null,
): SearchObservation {
  const ok = isV2Body(body);
  return {
    api: 'v2',
    engine: settings?.searchEngine ?? 'classic',
    page: positiveInt(params.get('page')) ?? 1,
    limit: positiveInt(params.get('limit')) ?? settings?.resultsLimit ?? 25,
    results: ok ? body.search.hits.hits.length : 0,
    totalResults: ok ? totalOf(body) : 0,
    cacheHit: false,
  };
}

/** Records one v2 search. Never throws (`recordSearch` swallows its own errors). */
export function recordV2Search(
  body: unknown,
  params: Pick<URLSearchParams, 'get'>,
  settings?: V2SearchSettings | null,
  sinks: {
    full: (o: SearchObservation) => void;
    requestOnly: (o: SearchObservation) => void;
  } = { full: recordSearch, requestOnly: recordSearchRequest },
): void {
  const observation = v2SearchObservation(body, params, settings);
  // A failed call is counted as a request, but never as a search that found 0: no result counts on
  // the span. The failure itself shows in `norse.downstream.requests` (outcome error/timeout).
  if (isV2Body(body)) sinks.full(observation);
  else sinks.requestOnly(observation);
}
