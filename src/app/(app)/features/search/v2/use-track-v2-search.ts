'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { useCallback } from 'react';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { useSearchLocationPayload } from '@/app/(app)/shared/hooks/use-search-location-payload';
import type { SearchLocationPayload } from '@/app/(app)/shared/lib/search-location-meta';

import { watchEmergency } from './emergency-watch';
import { trackV2Search } from './track-v2-search';

export function useTrackV2Search() {
  const appConfig = useAppConfig();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const locationPayload = useSearchLocationPayload();
  const utmSource = params?.get('utm_source');
  return useCallback(
    (search: {
      query: string;
      queryLabel?: string;
      queryType?: string;
      eventType?: string;
      locationPayload?: Promise<Partial<SearchLocationPayload>>;
    }) =>
      trackV2Search({
        query: search.query,
        queryLabel: search.queryLabel ?? search.query,
        originQueryType: search.queryType,
        eventType: search.eventType,
        searchEngine: appConfig.search.searchEngine,
        tenantId: appConfig.tenantId,
        sessionId: appConfig.sessionId,
        utmSource,
        emergency: watchEmergency(
          queryClient,
          appConfig.tenantId,
          search.query,
        ),
        locationPayload: search.locationPayload ?? locationPayload(),
      }),
    [
      appConfig.search.searchEngine,
      appConfig.sessionId,
      appConfig.tenantId,
      locationPayload,
      queryClient,
      utmSource,
    ],
  );
}
