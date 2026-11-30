'use client';

import { useAtomValue } from 'jotai';

import { SearchLocationActions } from '@/app/(app)/shared/components/search/search-location-actions';
import type { DistanceSelectProps } from '@/app/(app)/shared/components/search/distance-select';
import { searchCoordinatesAtom } from '@/app/(app)/shared/store/search';

import { useShowsRadiusBesideSort } from '../../hooks/use-shows-radius-beside-sort';

export function FilterPanelDistance({
  disabled,
  onValueChange,
}: Pick<DistanceSelectProps, 'disabled' | 'onValueChange'>) {
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const shownBesideSort = useShowsRadiusBesideSort();

  if (searchCoordinates.length !== 2 || shownBesideSort) return null;
  return (
    <SearchLocationActions
      className="mt-3 print:hidden"
      showUseMyLocationButton={false}
      distanceSelectProps={{ className: '', disabled, onValueChange }}
    />
  );
}
