import { atom } from 'jotai';

import { ResourceEntry } from '@/app/(app)/shared/lib/analytics';

import type { GeocodeResult } from '@/types/resource';

export type SearchLocationGeocode = Pick<
  GeocodeResult,
  'coordinates' | 'place' | 'postcode' | 'district'
>;

export type SearchState = typeof DEFAULT_SEARCH_STATE;

export const DEFAULT_SEARCH_STATE = {
  query: '',
  queryLabel: '',
  queryType: '',
  // Scope results to a single organization by its stable id (set when the user
  // picks an organization from the typeahead). Sent to /search as
  // organization_id; composes with query/query_type rather than replacing them.
  organizationId: '',
  href: '',
  target: '' as '' | '_self' | '_blank',
  searchTerm: '',
  searchLocation: '',
  searchCoordinates: [] as any[],
  searchLocationGeocode: null as SearchLocationGeocode | null,
  prevSearchLocation: '',
  searchLocationValidationError: '',
  searchDistance: '',
  // The Region id when the location is an area (state, county, city, ZIP):
  // searched as its shape, with no radius. Empty for an address or a point.
  searchRegion: '',
  searchRegionDistance: '',
};

export const searchAtom = atom<SearchState>(DEFAULT_SEARCH_STATE);

export const userCoordinatesAtom = atom([] as number[]);

// Currently searched term (This is the visible value in the input)
export const searchTermAtom = atom((get) => get(searchAtom).searchTerm);

export function organizationIdAfterText(
  search: SearchState,
  text: string,
  pickedId?: string,
) {
  return pickedId ?? (text === search.searchTerm ? search.organizationId : '');
}

// The below values are used specifically for the query parameters and are separate from the search term
export const queryAtom = atom((get) => get(searchAtom).query);
export const queryLabelAtom = atom((get) => get(searchAtom).queryLabel);
export const queryTypeAtom = atom((get) => get(searchAtom).queryType);

// Currently searched location
export const searchLocationAtom = atom((get) => get(searchAtom).searchLocation);
export const prevSearchLocationAtom = atom(
  (get) => get(searchAtom).prevSearchLocation,
);
export const searchLocationValidationErrorAtom = atom(
  (get) => get(searchAtom).searchLocationValidationError,
);
export const searchCoordinatesAtom = atom(
  (get) => get(searchAtom).searchCoordinates,
);
export const searchLocationGeocodeAtom = atom(
  (get) => get(searchAtom).searchLocationGeocode,
);

export const searchDistanceAtom = atom((get) => get(searchAtom).searchDistance);

export const searchRegionAtom = atom((get) => get(searchAtom).searchRegion);

export const searchEntryAtom = atom<ResourceEntry>(ResourceEntry.SearchCard);

/** The SEO landing page being shown, for analytics; null elsewhere. */
export const landingPageIdAtom = atom<string | null>(null);
