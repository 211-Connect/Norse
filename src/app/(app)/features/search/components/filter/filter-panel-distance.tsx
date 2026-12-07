'use client';

import { useAtomValue } from 'jotai';

import { SearchLocationActions } from '@/app/(app)/shared/components/search/search-location-actions';
import type { DistanceSelectProps } from '@/app/(app)/shared/components/search/distance-select';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { searchCoordinatesAtom } from '@/app/(app)/shared/store/search';

import { usesV2Results } from '../../utils/uses-v2-results';

export function FilterPanelDistance({
  disabled,
  onValueChange,
}: Pick<DistanceSelectProps, 'disabled' | 'onValueChange'>) {
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const hasAreaControl = usesV2Results(useAppConfig());

  if (searchCoordinates.length !== 2 || hasAreaControl) return null;
  return (
    <SearchLocationActions
      className="mt-3 print:hidden"
      showUseMyLocationButton={false}
      distanceSelectProps={{ className: '', disabled, onValueChange }}
    />
  );
}
