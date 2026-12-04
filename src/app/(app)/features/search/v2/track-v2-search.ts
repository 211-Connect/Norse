import { trackSearchEvent } from '@/app/(app)/shared/lib/analytics';
import type { SearchLocationPayload } from '@/app/(app)/shared/lib/search-location-meta';
import { deriveQueryType } from '@/app/(app)/shared/lib/search-utils';
import type { SearchEngine } from '@/types/appConfig';

import type { EmergencyState } from './emergency-watch';

export type TrackV2SearchInput = {
  query: string;
  queryLabel: string;
  originQueryType?: string;
  eventType?: string;
  searchEngine: SearchEngine;
  tenantId?: string;
  sessionId?: string;
  utmSource?: string | null;
  locationPayload: Promise<Partial<SearchLocationPayload>>;
  emergency: Promise<EmergencyState | null>;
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
  const queryType =
    input.eventType ??
    deriveQueryType({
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
  const located = input.locationPayload.then(
    (location) => ({ location }),
    (error: unknown) => ({ error }),
  );
  return input.emergency.then(async (emergency) => {
    if (!emergency || emergency.fired) {
      track(queryType, {
        ...base,
        emergency_popup: emergency ? String(emergency.popup) : 'unknown',
      });
      return true;
    }
    const result = await located;
    if ('error' in result) {
      console.error(
        'Failed to resolve search location for analytics',
        result.error,
      );
      return false;
    }
    track(
      queryType,
      { ...base, ...(result.location as Record<string, string>) },
      input.sessionId,
    );
    return true;
  });
}
