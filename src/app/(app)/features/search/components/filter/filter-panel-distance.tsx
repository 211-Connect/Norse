'use client';

import { SearchLocationActions } from '@/app/(app)/shared/components/search/search-location-actions';
import type { DistanceSelectProps } from '@/app/(app)/shared/components/search/distance-select';

import { useSearchResults } from '../../context/search-results-context';
import { useShowsRadiusBesideSort } from '../../hooks/use-shows-radius-beside-sort';
import { showsRadiusInFilterPanel } from '../../utils/radius';

export function FilterPanelDistance({
  disabled,
  onValueChange,
}: Pick<DistanceSelectProps, 'disabled' | 'onValueChange'>) {
  const { hasSearchCoordinates } = useSearchResults();
  const shownBesideSort = useShowsRadiusBesideSort();

  if (
    !showsRadiusInFilterPanel({
      hasCoordinates: hasSearchCoordinates,
      besideSort: shownBesideSort,
    })
  )
    return null;
  return (
    <SearchLocationActions
      className="mt-3 print:hidden"
      showUseMyLocationButton={false}
      distanceSelectProps={{ className: '', disabled, onValueChange }}
    />
  );
}
