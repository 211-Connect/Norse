'use client';

import { useAtomValue } from 'jotai';

import { SearchLocationActions } from '@/app/(app)/shared/components/search/search-location-actions';
import type { DistanceSelectProps } from '@/app/(app)/shared/components/search/distance-select';
import {
  searchCoordinatesAtom,
  searchRegionAtom,
} from '@/app/(app)/shared/store/search';

import { useShowsRadiusBesideSort } from '../../hooks/use-shows-radius-beside-sort';
import { RadiusExplainer } from './radius-explainer';

export function FilterPanelDistance({
  disabled,
  onValueChange,
}: Pick<DistanceSelectProps, 'disabled' | 'onValueChange'>) {
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const searchRegion = useAtomValue(searchRegionAtom);
  const shownBesideSort = useShowsRadiusBesideSort();

  const hasPlace = searchCoordinates.length === 2 || Boolean(searchRegion);
  if (!hasPlace || shownBesideSort) return null;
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
