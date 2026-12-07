'use client';

import { useAtomValue } from 'jotai';

import { SearchLocationActions } from '@/app/(app)/shared/components/search/search-location-actions';
import type { DistanceSelectProps } from '@/app/(app)/shared/components/search/distance-select';
import {
  searchCoordinatesAtom,
  searchRegionAtom,
} from '@/app/(app)/shared/store/search';

import { RadiusExplainer } from './radius-explainer';

export function FilterPanelDistance({
  disabled,
  onValueChange,
}: Pick<DistanceSelectProps, 'disabled' | 'onValueChange'>) {
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const searchRegion = useAtomValue(searchRegionAtom);
  // An area search shows the radius too (miles past its outline), even
  // without coordinates, as on a landing page.
  if (searchCoordinates.length !== 2 && !searchRegion) return null;
  return (
    <>
      <SearchLocationActions
        className="mt-3 print:hidden"
        showUseMyLocationButton={false}
        distanceSelectProps={{ className: '', disabled, onValueChange }}
      />
      <RadiusExplainer className="mt-1.5 print:hidden" />
    </>
  );
}
