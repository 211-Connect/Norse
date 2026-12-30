import {
  addChosenDistance,
  isPointSearchWithoutDistance,
} from '../utils/area-settings';
import { resultsBlockedWithoutPlace } from './guide-rules';
import { isUrgencyAnswered } from './v2-contract';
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
): 'v1' | 'v2' {
  return appConfig?.featureFlags?.enableV2Api === true ? 'v2' : 'v1';
}

const isPaged = (limit: number | undefined): limit is number =>
  limit !== undefined && Number.isInteger(limit) && limit > 0;

/** The call for a results page, map pins included: the server render, the browser and its navigations agree on it. */
export function v2PageCall(
  params: Parameters<typeof v2CallString>[0],
  limit: number | undefined,
): string {
  return v2CallString(params, { includePins: isPaged(limit) });
}

/**
 * The server render's call, the same as the browser's (`useV2Search`): a point without a distance gets the
 * tenant's default radius. (A saved one is already in the URL: `searchLinkCorrectionMiddleware`.)
 */
export function v2ServerCall(
  raw: RawParams,
  limit?: number,
  defaultRadius?: unknown,
) {
  const params = rawToSearchParams(raw);
  addChosenDistance(params, String(defaultRadius ?? ''));
  const callString = v2PageCall(params, limit);
  const incoming = new URLSearchParams(callString);
  if (isPaged(limit)) {
    incoming.set('limit', String(limit));
  }
  return { callString, incoming };
}

/**
 * Whether the browser's search depends on more than the page's URL (`useV2Url`), so its first render may
 * not have the final parameters yet:
 * - an answered urgency: only the browser knows if this visitor gave that answer (`isForeignUrgency`), and
 *   on a shared link it drops it;
 * - a point without a distance: the distance comes from an atom synced after the render (`SearchStateSync`).
 */
export function browserMayChangeSearch(params: URLSearchParams): boolean {
  return (
    isUrgencyAnswered(params.get('urgency')) ||
    isPointSearchWithoutDistance(params)
  );
}

/**
 * Whether the server render may record its search as the visitor's (docs/analytics-context-headers.md). Not
 * with an answered urgency: the browser may search again without it, and both would be recorded.
 */
export function serverRecordsSearch(raw: RawParams): boolean {
  return !isUrgencyAnswered(rawToSearchParams(raw).get('urgency'));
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
