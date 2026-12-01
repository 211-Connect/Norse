'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useAtomValue } from 'jotai';
import { useSearchParams } from 'next/navigation';
import { useCallback } from 'react';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { buildSearchLocationPayload } from '@/app/(app)/shared/lib/search-location-meta';
import {
  searchCoordinatesAtom,
  searchRegionAtom,
  userCoordinatesAtom,
} from '@/app/(app)/shared/store/search';

import { watchEmergency } from './emergency-watch';
import { trackV2Search } from './track-v2-search';

export function useTrackV2Search() {
  const appConfig = useAppConfig();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const searchRegion = useAtomValue(searchRegionAtom);
  const userCoordinates = useAtomValue(userCoordinatesAtom);
  const utmSource = params?.get('utm_source');
  return useCallback(
    (search: { query: string; queryLabel?: string; queryType?: string }) =>
      trackV2Search({
        query: search.query,
        queryLabel: search.queryLabel ?? search.query,
        originQueryType: search.queryType,
        searchEngine: appConfig.search.searchEngine,
        tenantId: appConfig.tenantId,
        sessionId: appConfig.sessionId,
        utmSource,
        emergency: watchEmergency(
          queryClient,
          appConfig.tenantId,
          search.query,
        ),
        locationPayload: buildSearchLocationPayload(
          Array.isArray(searchCoordinates) ? searchCoordinates : [],
          userCoordinates,
          appConfig.tenantId ?? '',
          searchRegion,
        ),
      }),
    [
      appConfig.search.searchEngine,
      appConfig.sessionId,
      appConfig.tenantId,
      queryClient,
      searchCoordinates,
      searchRegion,
      userCoordinates,
      utmSource,
    ],
  );
}
