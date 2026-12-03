'use client';

import { useAtomValue } from 'jotai';
import { useEffect } from 'react';

import { LocationSearchBar } from '@/app/(app)/shared/components/search/location-search-bar';
import { LOCATION_INPUT_ID } from '@/app/(app)/shared/lib/constants';
import { isEverywhereLocation } from '@/app/(app)/shared/lib/search-utils';
import {
  searchCoordinatesAtom,
  searchLocationAtom,
  searchRegionAtom,
} from '@/app/(app)/shared/store/search';

import {
  CLEAR_LOCATION_CHANGES,
  isPickedPlace,
  locationChanges,
} from '../v2/landing';
import { useV2Navigate } from '../v2/use-v2-search';

const DEFAULT_HEADING = 'Where should we look?';
const DEFAULT_DESCRIPTION =
  'We need your location to show services you can use.';

export function ResultsPlaceStep({
  heading = DEFAULT_HEADING,
  description = DEFAULT_DESCRIPTION,
}: {
  heading?: string;
  description?: string | null;
}) {
  const searchLocation = useAtomValue(searchLocationAtom);
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const searchRegion = useAtomValue(searchRegionAtom);
  const { write } = useV2Navigate();

  useEffect(() => {
    if (isEverywhereLocation(searchLocation)) {
      write(CLEAR_LOCATION_CHANGES, 'replace');
    } else if (isPickedPlace(searchCoordinates, searchRegion)) {
      write(
        locationChanges(searchLocation, searchCoordinates, searchRegion),
        'replace',
      );
    }
  }, [searchLocation]);

  return (
    <div className="flex flex-col gap-3" data-testid="results-place-step">
      <h2 tabIndex={-1} className="text-2xl font-semibold outline-none">
        {heading}
      </h2>
      {description && <p>{description}</p>}
      <LocationSearchBar
        inputId={LOCATION_INPUT_ID}
        listClassName="z-30 rounded-md border border-gray-300 shadow-lg"
        myLocationInline
        anchorList="input"
        commitAfterLoad
        rankEverywhere
        className="w-full"
      />
    </div>
  );
}
