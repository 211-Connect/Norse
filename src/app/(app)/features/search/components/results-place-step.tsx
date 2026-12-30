'use client';

import { useTranslation } from 'react-i18next';
import { useAtomValue } from 'jotai';
import { useEffect, useRef } from 'react';

import { LocationSearchBar } from '@/app/(app)/shared/components/search/location-search-bar';
import { useFlag } from '@/app/(app)/shared/hooks/use-flag';
import { RESULTS_PLACE_INPUT_ID } from '@/app/(app)/shared/lib/constants';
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

function usePlaceWriter() {
  const searchLocation = useAtomValue(searchLocationAtom);
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const searchRegion = useAtomValue(searchRegionAtom);
  const { write } = useV2Navigate();

  return () => {
    if (isEverywhereLocation(searchLocation)) {
      write(CLEAR_LOCATION_CHANGES, 'replace');
    } else if (isPickedPlace(searchCoordinates, searchRegion)) {
      write(
        locationChanges(searchLocation, searchCoordinates, searchRegion),
        'replace',
      );
    }
  };
}

export function useAskedPlaceWrite(asking: boolean) {
  const searchLocation = useAtomValue(searchLocationAtom);
  const writePlace = usePlaceWriter();
  const lastLocation = useRef(searchLocation);
  const wasAsking = useRef(asking);
  const inQuestion = useRef(false);

  useEffect(() => {
    const leave = () => {
      inQuestion.current = false;
    };
    const events = ['pointerdown', 'focusin'] as const;
    events.forEach((name) => window.addEventListener(name, leave, true));
    return () =>
      events.forEach((name) => window.removeEventListener(name, leave, true));
  }, []);

  useEffect(() => {
    if (lastLocation.current === searchLocation) return;
    lastLocation.current = searchLocation;
    if (wasAsking.current && inQuestion.current) writePlace();
  }, [searchLocation]);
  useEffect(() => {
    wasAsking.current = asking;
  });

  return () => {
    inQuestion.current = true;
  };
}

export function ResultsPlaceStep({
  onUse,
  heading,
  description,
}: {
  onUse: () => void;
  heading?: string;
  description?: string | null;
}) {
  const { t } = useTranslation('common');
  const writePlace = usePlaceWriter();
  const requireLocation = useFlag('requireUserLocation');

  useEffect(writePlace, []);

  return (
    <div
      className="flex flex-col gap-3"
      data-testid="results-place-step"
      onPointerDownCapture={onUse}
      onFocusCapture={onUse}
    >
      <h2 tabIndex={-1} className="text-2xl font-semibold outline-none">
        {heading ?? t('ui.guide.where')}
      </h2>
      {description !== null && (
        <p>{description ?? t('ui.guide.need_location')}</p>
      )}
      <LocationSearchBar
        inputId={RESULTS_PLACE_INPUT_ID}
        listClassName="z-30 rounded-md border border-gray-300 shadow-lg"
        myLocationInline
        anchorList="input"
        commitAfterLoad
        rankEverywhere
        excludeEverywhere={requireLocation}
        className="w-full"
      />
    </div>
  );
}
