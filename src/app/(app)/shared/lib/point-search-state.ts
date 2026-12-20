import type { GeocodeResult } from '@/types/resource';

import { startingDistance } from './search-distance-preference';

export function pointSearchState<
  T extends { searchRegion: string; searchCoordinates: unknown[] },
>(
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
    // With no earlier point there is no radius of the person's to keep.
    ...((previous.searchRegion || !previous.searchCoordinates?.length) && {
      searchDistance: startingDistance('', defaultRadius),
    }),
  };
}
