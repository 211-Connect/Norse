'use client';

import { useSearchParams } from 'next/navigation';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { useSearchResults } from '../context/search-results-context';
import { showsRadiusSelect } from '../utils/radius';
import { usesV2Results } from '../utils/uses-v2-results';
import { v2QueryText } from '../utils/v2-query-text';

export function useShowsRadiusBesideSort(): boolean {
  const appConfig = useAppConfig();
  const searchParams = useSearchParams();
  const { region, hasSearchCoordinates } = useSearchResults();

  return (
    usesV2Results(appConfig) &&
    Boolean(searchParams && v2QueryText(searchParams)) &&
    showsRadiusSelect({
      radiusValues: appConfig.search.radiusOptions,
      hasCoordinates: hasSearchCoordinates,
      region,
    })
  );
}
