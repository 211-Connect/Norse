'use client';

import { useAtomValue } from 'jotai';
import { useCallback } from 'react';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { buildSearchLocationPayload } from '@/app/(app)/shared/lib/search-location-meta';
import {
  searchCoordinatesAtom,
  searchDistanceAtom,
  searchLocationGeocodeAtom,
  searchRegionAtom,
  userCoordinatesAtom,
} from '@/app/(app)/shared/store/search';

/** Where the visitor searches, as every search analytics event records it. */
export function useSearchLocationPayload() {
  const { tenantId } = useAppConfig();
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const userCoordinates = useAtomValue(userCoordinatesAtom);
  const searchRegion = useAtomValue(searchRegionAtom);
  const searchLocationGeocode = useAtomValue(searchLocationGeocodeAtom);
  const searchDistance = useAtomValue(searchDistanceAtom);

  return useCallback(
    () =>
      buildSearchLocationPayload(
        Array.isArray(searchCoordinates) ? searchCoordinates : [],
        userCoordinates,
        tenantId ?? '',
        searchRegion,
        searchLocationGeocode,
        searchDistance,
      ),
    [
      tenantId,
      searchCoordinates,
      userCoordinates,
      searchRegion,
      searchLocationGeocode,
      searchDistance,
    ],
  );
}
