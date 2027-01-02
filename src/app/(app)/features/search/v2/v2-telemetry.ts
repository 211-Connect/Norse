import {
  recordSearch,
  recordSearchRequest,
  type SearchObservation,
} from '@/lib/telemetry/search';
import type { SearchEngine } from '@/types/appConfig';

import { isV2Body, totalOf, toPageResponse } from './v2-contract';

export type V2SearchSettings = {
  searchEngine?: SearchEngine;
  resultsLimit?: number;
};

const positiveInt = (value: string | null | undefined): number | undefined => {
  const n = parseInt(value ?? '', 10);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

export function v2SearchObservation(
  body: unknown,
  params: Pick<URLSearchParams, 'get'>,
  settings?: V2SearchSettings | null,
): SearchObservation {
  const view = isV2Body(body) ? toPageResponse(body) : null;
  return {
    api: 'v2',
    engine: settings?.searchEngine ?? 'classic',
    page: positiveInt(params.get('page')) ?? 1,
    limit: positiveInt(params.get('limit')) ?? settings?.resultsLimit ?? 25,
    results: view ? view.search.hits.hits.length : 0,
    totalResults: view ? totalOf(view) : 0,
    cacheHit: false,
  };
}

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

  if (isV2Body(body)) sinks.full(observation);
  else sinks.requestOnly(observation);
}
