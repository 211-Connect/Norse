import type { SearchState } from '../store/search';

/** Everything of the search form that describes where to search. */
export function locationState(search: SearchState) {
  return {
    searchLocation: search.searchLocation,
    prevSearchLocation: search.searchLocation,
    searchCoordinates: search.searchCoordinates,
    searchLocationGeocode: search.searchLocationGeocode,
    searchLocationValidationError: '',
    searchDistance: search.searchDistance,
    searchRegion: search.searchRegion,
    searchRegionDistance: search.searchRegionDistance,
  } satisfies Partial<SearchState>;
}
