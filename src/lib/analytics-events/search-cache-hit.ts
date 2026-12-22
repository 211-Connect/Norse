import { after } from 'next/server';
import { validate, version } from 'uuid';

import { API_URL } from '@/app/(app)/shared/lib/constants';
import { FetchError } from '@/app/(app)/shared/lib/fetchError';
import { fetchWrapper } from '@/app/(app)/shared/lib/fetchWrapper';
import type { RefinementNavFrom } from '@/app/(app)/shared/lib/nav-from/nav-from';
import { toSearchParams } from '@/app/(app)/shared/lib/search-params';
import type { FindResourcesQuery } from '@/app/(app)/shared/services/search-service';
import type { SearchEngine } from '@/types/appConfig';
import {
  type AnalyticsVisitorContext,
  analyticsVisitorContext,
} from '@/lib/analytics-context/context-headers';
import { getApiHeaders } from '@/lib/api';
import { createLogger } from '@/lib/logger';

const log = createLogger('analytics-events');

/** Longest `sessionId`, `widgetId` and result id (serviceAtLocationId) the contract accepts. */
const ID_MAX_LENGTH = 128;

/**
 * Norse-API's `SearchCacheHitInputDto` (docs/analytics-events.md). Only these fields: the contract rejects
 * unknown ones. Norse-API turns it into the stored row, with the same search fields as the search
 * `resultsFromSearchId` points to. `ts` and `consumerId` are set by Norse-API.
 */
export type SearchCacheHitEvent = {
  event: 'search';
  eventId: string;
  eventVersion: 1;
  tenantId: string;
  sessionId?: string;
  surface: AnalyticsVisitorContext['surface'];
  searchId: string;
  parentRequestId?: string;
  refinementType?: RefinementNavFrom['refinementType'];
  widgetId?: string;
  websiteId?: string;
  utmSource?: string;
  referrerHost?: string;
  botVerdict?: NonNullable<AnalyticsVisitorContext['botVerdict']>;
  page: number;
  limit: number;
  servedFrom: 'norse_cache';
  resultsFromSearchId: string;
  // The cached search, as Norse sent it to `GET /search` (`toSearchParams`), filled in by the rules
  // Norse-API uses for its own `norse_api` row, so both rows carry the same search fields. Instead of
  // `place`, Norse sends the raw `coordinates`, `region` and `distance`: Norse-API resolves the place with
  // the same code as for the original search and never stores the raw values.
  /** The API version of the cached search; Norse calls only v1 today. */
  apiVersion: 'v1';
  /** `hybrid` for `queryType: "hybrid"`, else `classic`, as Norse-API records a v1 search. */
  engine: 'hybrid' | 'classic';
  queryType: string;
  /** Trimmed; null when empty. */
  query: string | null;
  /** The index language, as Norse-API reduces `accept-language` (`analyticsLocale`). */
  locale: string;
  /** serviceAtLocationId of every cached result, in order. */
  results: string[];
  /** Results the cached page holds, with or without an id (as Norse-API counts hits). */
  resultCount: number;
  /** `[longitude, latitude]`, as sent in `coords`. */
  coordinates?: [number, number];
  /** The Region id sent as `region`. */
  region?: string;
  /** Miles, as sent in `distance`. */
  distance?: number;
  /**
   * The visitor's `[longitude, latitude]` (the `user-coords` cookie, as `x-user-coords` on a search): Norse-API
   * resolves `userPlace` from it and never stores it (ISS-3169). Left out when the visitor shared no location.
   */
  userCoordinates?: [number, number];
  // The v2 fields: empty on a v1 search. Sent from the cached response once Norse calls v2.
  modelVersion: null;
  rulesVersion: null;
  limitedLocale: null;
  request: null;
  needs: [];
  urgency: null;
  questions: [];
  weakMatch: null;
  /** Not recorded, as on Norse-API's own rows. */
  filters: null;
};

export type SearchCacheHit = {
  tenantId: string;
  locale: string;
  /** The new searchId Norse made for this showing of the results. */
  searchId: string;
  /** The searchId stored with the cached results; absent in an entry cached before it was stored. */
  resultsFromSearchId?: string;
  page: number;
  limit: number;
  /** The page change or refinement this search follows (docs/nav-from.md). */
  navFrom?: RefinementNavFrom;
  /** The page URL's `widgetId`; sent only when the surface is `widget`. */
  widgetId?: string;
  /** The search as `findResources` got it, and the cached page of results. */
  query: FindResourcesQuery;
  searchEngine: SearchEngine;
  results: Record<string, unknown>[];
};

/**
 * `value` lower-cased when it is a UUIDv7, else undefined: the contract requires v7 for the ids Norse-API
 * and Norse make (`searchId`, `parentRequestId`, `resultsFromSearchId`).
 */
export function normalizeUuidV7(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const lower = value.trim().toLowerCase();
  return validate(lower) && version(lower) === 7 ? lower : undefined;
}

const withinIdLength = (value: string | undefined) =>
  value && value.length <= ID_MAX_LENGTH ? value : undefined;

/**
 * The event's `locale`, as Norse-API reduces the `accept-language` of a search (`searchLocale` in
 * Norse-API's search-event.service.ts; change both together): the first language, the region dropped and
 * a script kept, so a cached showing groups with the search it came from.
 *
 *   `es-MX` → `es`    `zh-Hant-TW` → `zh-hant`    none → `en`
 */
export function analyticsLocale(locale: string): string {
  const first = locale.split(',')[0].split(';')[0].trim();
  const [base, second] = first.toLowerCase().split(/[-_]/);
  if (!base) return 'en';
  return second?.length === 4 ? `${base}-${second}` : base;
}

/** How long the post may take before it is abandoned (and logged). */
const POST_TIMEOUT_MS = 5_000;

/** Most problems of a rejected batch written to the log. */
const LOGGED_PROBLEMS_MAX = 10;

/**
 * The event for a cache hit, or null when none is sent: outside a request (no context), for a known bot
 * (Arcjet verdict `bot`), or without the original searchId (`resultsFromSearchId` would be unknown).
 */
export function searchCacheHitEvent(
  hit: SearchCacheHit,
  context: AnalyticsVisitorContext | null,
): SearchCacheHitEvent | null {
  if (!context || context.botVerdict === 'bot' || !hit.resultsFromSearchId) {
    return null;
  }
  // nav-from accepts any UUID, the contract only v7: an older id is dropped, not the event.
  const parentRequestId = normalizeUuidV7(hit.navFrom?.searchId);
  const sessionId = withinIdLength(context.sessionId);
  // A free-text CMS field; the contract wants a UUID, and one bad field would fail the whole event.
  const websiteId = validate(context.websiteId ?? '')
    ? context.websiteId
    : undefined;
  const widgetId =
    context.surface === 'widget'
      ? withinIdLength(hit.widgetId?.trim())
      : undefined;
  // The cached search as Norse-API got it: the same `toSearchParams` as the original GET /search.
  const params = toSearchParams({
    query: hit.query,
    locale: hit.locale,
    searchEngine: hit.searchEngine,
  });
  const [lng, lat] = hit.query.coordinates ?? [];
  const coordinates: [number, number] | undefined =
    params.coords && Number.isFinite(lng) && Number.isFinite(lat)
      ? [lng, lat]
      : undefined;
  const distance =
    params.distance === undefined ? undefined : Number(params.distance);

  return {
    event: 'search',
    eventId: hit.searchId,
    eventVersion: 1,
    tenantId: hit.tenantId,
    ...(sessionId && { sessionId }),
    surface: context.surface,
    searchId: hit.searchId,
    ...(parentRequestId && {
      parentRequestId,
      refinementType: hit.navFrom?.refinementType,
    }),
    ...(widgetId && { widgetId }),
    ...(websiteId && { websiteId }),
    ...(context.utmSource && { utmSource: context.utmSource }),
    ...(context.referrerHost && { referrerHost: context.referrerHost }),
    ...(context.botVerdict && { botVerdict: context.botVerdict }),
    page: hit.page,
    limit: hit.limit,
    servedFrom: 'norse_cache',
    resultsFromSearchId: hit.resultsFromSearchId,
    apiVersion: 'v1',
    engine: params.query_type === 'hybrid' ? 'hybrid' : 'classic',
    modelVersion: null,
    rulesVersion: null,
    queryType: params.query_type,
    query: params.query || null,
    locale: analyticsLocale(hit.locale),
    limitedLocale: null,
    request: null,
    needs: [],
    urgency: null,
    questions: [],
    results: hit.results
      .map((item) => item.id)
      .filter(
        (id): id is string =>
          typeof id === 'string' && id.length > 0 && id.length <= ID_MAX_LENGTH,
      ),
    resultCount: hit.results.length,
    ...(coordinates && { coordinates }),
    ...(params.region && { region: params.region }),
    ...(distance !== undefined &&
      Number.isFinite(distance) &&
      distance >= 0 && { distance }),
    ...(context.userCoordinates && {
      userCoordinates: context.userCoordinates,
    }),
    filters: null,
    weakMatch: null,
  };
}

type RecordDeps = {
  readContext?: typeof analyticsVisitorContext;
  /** Runs the post after the response; `after()` in a request. */
  schedule?: (task: () => Promise<void>) => void;
};

/**
 * Records a search Norse answered from its own cache: at most one `search` event (`searchCacheHitEvent`),
 * posted to Norse-API after the response. Reads the visitor context now, while the request is live.
 * True when the event was scheduled: only then may the page use `hit.searchId`. Never throws.
 */
export async function recordSearchCacheHit(
  hit: SearchCacheHit,
  { readContext = analyticsVisitorContext, schedule = after }: RecordDeps = {},
): Promise<boolean> {
  try {
    if (!hit.resultsFromSearchId) return false;
    const event = searchCacheHitEvent(
      hit,
      await readContext(hit.tenantId, hit.locale),
    );
    if (!event) return false;
    schedule(() => postAnalyticsEvents(hit.tenantId, [event]));
    return true;
  } catch (error) {
    log.warn(
      { errName: error instanceof Error ? error.name : typeof error },
      'Search cache-hit event not scheduled',
    );
    return false;
  }
}

/** POST /analytics/v2/events (Norse-API ISS-2926): one try, a failure is only logged. Never throws. */
export async function postAnalyticsEvents(
  tenantId: string,
  events: SearchCacheHitEvent[],
): Promise<void> {
  try {
    const response = await fetchWrapper<Response>(
      `${API_URL}/analytics/v2/events`,
      {
        method: 'POST',
        headers: {
          ...(await getApiHeaders(tenantId)),
          'content-type': 'application/json',
        },
        body: { events },
        // 202 with no body.
        parseResponse: false,
        telemetry: { dependency: 'norse_api', operation: 'analytics' },
        // Runs in `after()`: a hung call must not keep the request open.
        signal: AbortSignal.timeout(POST_TIMEOUT_MS),
      },
    );
    if (!response) {
      log.warn({ tenantId }, 'Analytics events not posted: no response');
    }
  } catch (error) {
    const response = error instanceof FetchError ? error.response : undefined;
    log.warn(
      {
        tenantId,
        errName: error instanceof Error ? error.name : typeof error,
        status: response?.status,
        // A 400 lists the broken fields (`events[i].field: message`), never their values: a bug in Norse.
        ...(response?.status === 400 && {
          problems: problemsOf(response.data),
        }),
      },
      'Analytics events rejected by Norse-API',
    );
  }
}

function problemsOf(data: unknown): string[] | undefined {
  const message = (data as { message?: unknown } | undefined)?.message;
  if (!Array.isArray(message)) return undefined;
  return message
    .filter((item): item is string => typeof item === 'string')
    .slice(0, LOGGED_PROBLEMS_MAX);
}
