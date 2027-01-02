import { isEverywhereLocation } from '@/app/(app)/shared/lib/search-utils';
import type { SearchEngine } from '@/types/appConfig';

import {
  applyWriterRules,
  liftQueryString,
  serializeSearchUrl,
  UNSTATED,
} from '../intent';
import { newSearchChanges } from './search-params-table';
import { nextV2Params, type V2Changes } from './v2-contract';
import { taxonomyLinkCode } from './v2-request';

export const LANDING_PATH = '/find';

export function isDirectResultsLink(
  params: Pick<URLSearchParams, 'get'>,
): boolean {
  const hasQuery = Boolean(
    params.get('query')?.trim() || params.get('searchTerm')?.trim(),
  );
  return Boolean(
    params.get('taxonomy')?.trim() ||
    params.get('organization_id')?.trim() ||
    taxonomyLinkCode(params) !== null ||
    (!hasQuery && params.get('needs')?.trim()),
  );
}

export function resultsUrlFor(
  search: string,
  searchEngine: SearchEngine,
  basePath = '',
): string {
  const { intent, envelope } = liftQueryString(search);
  const written = applyWriterRules(
    { ...intent, refine: UNSTATED },
    { ...envelope, sllc: '1' },
    { searchEngine },
  );
  return serializeSearchUrl(written.intent, written.envelope, basePath);
}

export type LandingStep =
  'box' | 'loading' | 'question' | 'location' | 'results';

export function landingStep(state: {
  query: string;
  hasData: boolean;
  showLocation: boolean;
  hasQuestion: boolean;
}): LandingStep {
  if (!state.query) return 'box';
  if (!state.hasData) return 'loading';
  if (state.showLocation) return 'location';
  if (state.hasQuestion) return 'question';
  return 'results';
}

export function isResultsPath(pathname: string | null | undefined): boolean {
  return /^(\/[a-z]{2}(-[A-Za-z]{2})?)?\/search\/?$/.test(pathname ?? '');
}

export function landingLocationLabel(
  location: string | null | undefined,
): string | null {
  const text = (location ?? '').trim();
  if (!text || isEverywhereLocation(text)) return null;
  return text;
}

export const EMPTY_QUERY_CHANGES: V2Changes = {
  query: '',
  query_label: null,
  asked: null,
};

export const CLEAR_LOCATION_CHANGES: V2Changes = {
  location: null,
  coords: null,
  region: null,
  radius_match: null,
  distance: null,
};

export function locationChanges(
  location: string,
  coords: number[] | string | null | undefined,
  region: string | null | undefined,
): V2Changes {
  const text = Array.isArray(coords) ? coords.join(',') : (coords ?? '');
  return {
    location,
    coords: text || null,
    region: region || null,
    ...(region ? { distance: null } : {}),
  };
}

export function withNewPlace(
  current: Pick<URLSearchParams, 'get' | 'toString'>,
  newSearchUrl: string,
): string {
  const written = new URLSearchParams(newSearchUrl.split('?')[1]);
  const place = Object.fromEntries(
    Object.keys(CLEAR_LOCATION_CHANGES).map((key) => [key, written.get(key)]),
  );
  const picked = Object.values(place).some(Boolean);
  return nextV2Params(current, {
    ...place,
    ...(picked && { town: 'off' }),
  }).toString();
}

export function placeChanges(
  location: string,
  coords: number[] | string | null | undefined,
  region: string | null | undefined,
): V2Changes | null {
  if (isEverywhereLocation(location)) return CLEAR_LOCATION_CHANGES;
  if (!isPickedPlace(coords, region)) return null;
  return locationChanges(location, coords, region);
}

export function toLandingUrl(resultsUrl: string): string {
  const at = resultsUrl.indexOf('?');
  if (at === -1) return LANDING_PATH;
  const params = new URLSearchParams(resultsUrl.slice(at + 1));
  if (params.get('query')?.trim() && !params.has('refine')) {
    return `${LANDING_PATH}${resultsUrl.slice(at)}&refine=1`;
  }
  return `${LANDING_PATH}${resultsUrl.slice(at)}`;
}

export function isPickedPlace(
  coords: unknown[] | string | null | undefined,
  region: string | null | undefined,
): boolean {
  const point = Array.isArray(coords) ? coords.length > 0 : Boolean(coords);
  return point || Boolean(region);
}

export interface PlaceBeforeChange {
  location: string;
  coordinates: unknown[];
  region: string;
}

export function restorePlace<T extends object>(
  prev: T,
  before: PlaceBeforeChange,
): T {
  return {
    ...prev,
    searchLocation: before.location,
    prevSearchLocation: before.location,
    searchCoordinates: before.coordinates,
    searchRegion: before.region,
    searchLocationValidationError: '',
  };
}

export function suggestionPickChanges(
  option: {
    value: string;
    query?: string;
    queryType?: string;
    organizationId?: string;
  },
  current: Pick<URLSearchParams, 'keys'>,
): V2Changes {
  const code = option.queryType === 'taxonomy' ? option.query : undefined;
  return newSearchChanges(current, {
    query: code || option.value,
    query_type: code ? 'taxonomy' : null,
    query_label: code ? option.value : null,
    organization_id: option.organizationId || null,
  });
}

export function emptyPlaceEnter({
  typed,
  highlighted,
  requireLocation,
}: {
  typed: string;
  highlighted: boolean;
  requireLocation: boolean;
}): 'ignore' | 'ask' | 'anywhere' {
  if (typed.trim() || highlighted) return 'ignore';
  return requireLocation ? 'ask' : 'anywhere';
}
