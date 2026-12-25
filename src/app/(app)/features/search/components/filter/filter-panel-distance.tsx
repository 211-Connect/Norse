'use client';

import { useAtomValue } from 'jotai';
import { useCallback } from 'react';

import { SearchLocationActions } from '@/app/(app)/shared/components/search/search-location-actions';
import type { DistanceSelectProps } from '@/app/(app)/shared/components/search/distance-select';
import { cn } from '@/app/(app)/shared/lib/utils';
import {
  searchCoordinatesAtom,
  searchRegionAtom,
} from '@/app/(app)/shared/store/search';

import { RadiusExplainer } from './radius-explainer';
import { useSearchResultsNavigation } from './use-search-results-navigation';

export function useDistanceChange() {
  const { isPending, updateSearch } = useSearchResultsNavigation();
  const onValueChange = useCallback(
    (distance: string) => {
      updateSearch((intent) => ({
        ...intent,
        distance: { stated: true, value: distance },
      }));
    },
    [updateSearch],
  );
  return { isPending, onValueChange };
}

export function FilterPanelDistance({
  disabled,
  onValueChange,
  className,
  compact,
  idSuffix,
}: Pick<
  DistanceSelectProps,
  'className' | 'disabled' | 'onValueChange' | 'compact' | 'idSuffix'
>) {
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const searchRegion = useAtomValue(searchRegionAtom);
  // An area search shows the radius too (miles past its outline), even
  // without coordinates, as on a landing page.
  if (searchCoordinates.length !== 2 && !searchRegion) return null;
  return (
    <>
      <SearchLocationActions
        className={cn('print:hidden', className)}
        showUseMyLocationButton={false}
        distanceSelectProps={{
          className: compact ? '' : 'w-full',
          triggerClassName: compact ? undefined : 'w-auto min-w-0 flex-1',
          disabled,
          onValueChange,
          compact,
          idSuffix,
        }}
      />
      <RadiusExplainer className="basis-full print:hidden" />
    </>
  );
}
