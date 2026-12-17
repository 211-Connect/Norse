import type { GeocodeResult } from '@/types/resource';

import { startingDistance } from './search-distance-preference';

export function pointSearchState<T extends { searchRegion: string }>(
  previous: T,
  location: GeocodeResult,
  defaultRadius: number | undefined,
) {
  return {
    ...previous,
    searchLocationGeocode: location,
    searchLocation: location.address,
    searchCoordinates: location.coordinates,
    // Seed prevSearchLocation so useLocations fetches the address
    // and the Autocomplete block UX can activate on the result.
    prevSearchLocation: location.address,
    searchLocationValidationError: '',
    // A reverse-geocoded address is a point: radius search.
    searchRegion: '',
    ...(previous.searchRegion && {
      searchDistance: startingDistance('', defaultRadius),
    }),
  };
}
