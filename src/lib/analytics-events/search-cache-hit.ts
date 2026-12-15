import { after } from 'next/server';
import { validate, version } from 'uuid';

import { API_URL } from '@/app/(app)/shared/lib/constants';
import { FetchError } from '@/app/(app)/shared/lib/fetchError';
import { fetchWrapper } from '@/app/(app)/shared/lib/fetchWrapper';
import type { RefinementNavFrom } from '@/app/(app)/shared/lib/nav-from/nav-from';
import {
  type AnalyticsVisitorContext,
  analyticsVisitorContext,
} from '@/lib/analytics-context/context-headers';
import { getApiHeaders } from '@/lib/api';
import { createLogger } from '@/lib/logger';

const log = createLogger('analytics-events');

/** Longest `sessionId` and `widgetId` the contract accepts. */
const ID_MAX_LENGTH = 128;

/**
 * Norse-API's `SearchFromCacheEventDto` (docs/analytics-events.md). Only these fields: the contract rejects
 * unknown ones, and the query, results and place come from the search `resultsFromSearchId` points to.
 * `ts` and `consumerId` are set by Norse-API.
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
};

export type SearchCacheHit = {
  tenantId: string;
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
  locale: string,
  { readContext = analyticsVisitorContext, schedule = after }: RecordDeps = {},
): Promise<boolean> {
  try {
    if (!hit.resultsFromSearchId) return false;
    const event = searchCacheHitEvent(
      hit,
      await readContext(hit.tenantId, locale),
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
