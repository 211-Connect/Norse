import { v2QueryText } from '../utils/v2-query-text';
import { lastPageWithinPinLimit, MAP_PINS_LIMIT } from '../utils/map-pins';
import { resultsBlockedWithoutPlace } from './guide-rules';
import { v2CallString } from './v2-seed';

type RawParams = Record<string, string | string[] | undefined>;

export function rawToSearchParams(raw: RawParams): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) {
      params.append(key, v);
    }
  }
  return params;
}

export function serverSearchPlan(
  appConfig: { featureFlags?: { enableV2Api?: boolean } } | null | undefined,
  raw: RawParams,
): 'v1' | 'v2' {
  return appConfig?.featureFlags?.enableV2Api === true &&
    v2QueryText(rawToSearchParams(raw)) !== ''
    ? 'v2'
    : 'v1';
}

export function v2PageCap(
  settings: { showAllResultsOnMap?: boolean } | undefined,
  limit: number | undefined,
): number | undefined {
  if (!settings?.showAllResultsOnMap || !limit || limit <= 0) return undefined;
  return lastPageWithinPinLimit(limit);
}

export function v2ServerCall(
  raw: RawParams,
  limit?: number,
  settings?: { showAllResultsOnMap?: boolean },
) {
  const maxPage = v2PageCap(settings, limit);
  const callString = v2CallString(
    rawToSearchParams(raw),
    maxPage,
    undefined,
    true,
    {
      includePins: maxPage !== undefined,
    },
  );
  const incoming = new URLSearchParams(callString);
  if (limit !== undefined && Number.isInteger(limit) && limit > 0) {
    incoming.set('limit', String(limit));
  }
  return { callString, incoming };
}

export function cappedListTotal(
  total: number,
  showAllResultsOnMap: boolean | undefined,
): { totalResults: number; isTotalCapped: boolean } {
  const totalResults = showAllResultsOnMap
    ? Math.min(total, MAP_PINS_LIMIT)
    : total;
  return { totalResults, isTotalCapped: totalResults < total };
}

export function seedOnServer({
  plan,
  isClientNavigation,
  placeMissing = false,
}: {
  plan: 'v1' | 'v2';
  isClientNavigation: boolean;
  placeMissing?: boolean;
}): boolean {
  return plan === 'v2' && !isClientNavigation && !placeMissing;
}

export function serverPlaceMissing(
  appConfig:
    { featureFlags?: { requireUserLocation?: boolean } } | null | undefined,
  raw: RawParams,
): boolean {
  const params = rawToSearchParams(raw);
  return resultsBlockedWithoutPlace({
    requireLocation: appConfig?.featureFlags?.requireUserLocation === true,
    urlLocation: params.get('location'),
    urlCoords: params.get('coords'),
    searchLocation: null,
    searchCoordinates: null,
    searchRegion: params.get('region'),
  });
}

export async function serverSearch<V2, V1>({
  plan,
  isClientNavigation,
  placeMissing,
  runV2,
  runV1,
}: {
  plan: 'v1' | 'v2';
  isClientNavigation: boolean;
  placeMissing: boolean;
  runV2: () => Promise<V2 | null>;
  runV1: () => Promise<V1>;
}): Promise<{ engine: 'v1' | 'v2'; v2: V2 | null; v1: V1 | null }> {
  if (plan === 'v1') return { engine: 'v1', v2: null, v1: await runV1() };
  const v2 = seedOnServer({ plan, isClientNavigation, placeMissing })
    ? await runV2()
    : null;
  return { engine: 'v2', v2, v1: null };
}
