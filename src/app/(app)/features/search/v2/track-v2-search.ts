import { trackSearchEvent } from '@/app/(app)/shared/lib/analytics';
import type { SearchLocationPayload } from '@/app/(app)/shared/lib/search-location-meta';
import { deriveQueryType } from '@/app/(app)/shared/lib/search-utils';
import type { SearchEngine } from '@/types/appConfig';

export type TrackV2SearchInput = {
  query: string;
  queryLabel: string;
  originQueryType?: string;
  searchEngine: SearchEngine;
  tenantId?: string;
  sessionId?: string;
  utmSource?: string | null;
  locationPayload: Promise<Partial<SearchLocationPayload>>;
};

export type TrackSearchEvent = (
  queryType: string | undefined,
  data: Record<string, string>,
  sessionId?: string,
) => void;

export function trackV2Search(
  input: TrackV2SearchInput,
  track: TrackSearchEvent = trackSearchEvent,
): Promise<boolean> {
  const query = input.query.trim();
  if (!query) return Promise.resolve(false);
  const queryType = deriveQueryType({
    searchEngine: input.searchEngine,
    originQueryType: input.originQueryType,
    query,
  });
  const base = {
    query,
    queryLabel: input.queryLabel,
    tenantId: input.tenantId ?? '',
    ...(input.utmSource ? { utm_source: input.utmSource } : {}),
  };
  return input.locationPayload.then(
    (location) => {
      track(
        queryType,
        { ...base, ...(location as Record<string, string>) },
        input.sessionId,
      );
      return true;
    },
    (error) => {
      console.error('Failed to resolve search location for analytics', error);
      return false;
    },
  );
}
