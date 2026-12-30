import { cookies, headers } from 'next/headers';

import { SESSION_ID } from '@/app/(app)/shared/lib/constants';
import { getAppConfigWithoutHost } from '@/app/(app)/shared/utils/appConfig';

import { requestBotVerdict } from './bot-verdict';
import {
  type AnalyticsRequestContext,
  type BotVerdictHeader,
  type NorseSurface,
  encodeHeaderValue,
  readAnalyticsRequestContext,
} from './context';
import {
  USER_COORDS_COOKIE,
  userCoordinatesFromCookie,
  userCoordsFromCookie,
} from './user-coords';

/** Norse-API headers this module sets (docs/analytics-context-headers.md). */
export type AnalyticsContextHeaders = Partial<
  Record<
    | 'x-session-id'
    | 'x-surface'
    | 'x-widget-id'
    | 'x-website-id'
    | 'x-utm-source'
    | 'x-referrer-host'
    | 'x-bot-verdict',
    string
  >
>;

/** The visitor context behind `AnalyticsContextHeaders`, as plain values (`widgetId` and `utmSource` not encoded). */
export type AnalyticsVisitorContext = {
  sessionId?: string;
  surface: NorseSurface;
  widgetId?: string;
  websiteId?: string;
  utmSource?: string;
  referrerHost?: string;
  botVerdict?: BotVerdictHeader;
  /** The `user-coords` cookie as `[longitude, latitude]`, for the cache-hit event only (never a header here). */
  userCoordinates?: [number, number];
};

/**
 * Context only Norse knows, for the analytics events: the visitor's session, surface, the tenant's Umami
 * website, `utm_source`, the referring site and the Arcjet verdict. Read it while the request is live (not in
 * `after()`). Never throws: null outside a request (warm-up jobs, scripts).
 *
 * `requestContext` replaces what the proxy forwarded (surface, `utm_source`, referring site), for a route
 * the proxy does not run on (`/api/v2-search`, docs/analytics-context-headers.md).
 */
export async function analyticsVisitorContext(
  tenantId: string,
  locale: string,
  requestContext?: AnalyticsRequestContext,
): Promise<AnalyticsVisitorContext | null> {
  let requestHeaders: Awaited<ReturnType<typeof headers>>;
  let cookieList: Awaited<ReturnType<typeof cookies>>;
  try {
    [requestHeaders, cookieList] = await Promise.all([headers(), cookies()]);
  } catch {
    // No request: a warm-up job or a script. Nothing to say about a visitor.
    return null;
  }

  const context = requestContext ?? readAnalyticsRequestContext(requestHeaders);
  const sessionId = cookieList.get(SESSION_ID)?.value;
  const userCoordinates = userCoordinatesFromCookie(
    cookieList.get(USER_COORDS_COOKIE)?.value,
  );
  const botVerdict = requestBotVerdict();
  const websiteId = await umamiWebsiteIdFor(tenantId, locale);

  return {
    ...(sessionId && { sessionId }),
    surface: context.surface,
    ...(context.widgetId && { widgetId: context.widgetId }),
    ...(websiteId && { websiteId }),
    ...(context.utmSource && { utmSource: context.utmSource }),
    ...(context.referrerHost && { referrerHost: context.referrerHost }),
    ...(botVerdict && { botVerdict }),
    ...(userCoordinates && { userCoordinates }),
  };
}

/**
 * `analyticsVisitorContext` as headers, for Norse-API's `search` and `resource_fetch` events (ISS-2922).
 * Norse-API trusts them only from Norse (ISS-2921).
 *
 * Add them where the call is made on a cache miss, never to a cache key: they differ per visitor.
 * Never throws: outside a request (warm-up jobs) it returns nothing.
 */
export async function analyticsContextHeaders(
  tenantId: string,
  locale: string,
  requestContext?: AnalyticsRequestContext,
): Promise<AnalyticsContextHeaders> {
  const context = await analyticsVisitorContext(
    tenantId,
    locale,
    requestContext,
  );
  if (!context) return {};

  return {
    ...(context.sessionId && { 'x-session-id': context.sessionId }),
    'x-surface': context.surface,
    // Always percent-encoded, like x-utm-source; Norse-API decodes both.
    ...(context.widgetId && {
      'x-widget-id': encodeHeaderValue(context.widgetId),
    }),
    ...(context.websiteId && { 'x-website-id': context.websiteId }),
    // Always percent-encoded; Norse-API decodes it (docs/analytics-context-headers.md).
    ...(context.utmSource && {
      'x-utm-source': encodeHeaderValue(context.utmSource),
    }),
    ...(context.referrerHost && { 'x-referrer-host': context.referrerHost }),
    ...(context.botVerdict && { 'x-bot-verdict': context.botVerdict }),
  };
}

/** `x-user-coords` from the `user-coords` cookie (ISS-2945). Search calls only, never in a cache key. */
export async function userCoordsHeaders(): Promise<{
  'x-user-coords'?: string;
}> {
  try {
    const value = userCoordsFromCookie(
      (await cookies()).get(USER_COORDS_COOKIE)?.value,
    );
    return value ? { 'x-user-coords': value } : {};
  } catch {
    return {}; // outside a request
  }
}

/**
 * The main Umami website of the page's tenant (the one its pages report to). Only when the page's tenant
 * is the one being called for; the app config is cached per request, so this costs no extra fetch.
 */
async function umamiWebsiteIdFor(
  tenantId: string,
  locale: string,
): Promise<string | undefined> {
  try {
    const appConfig = await getAppConfigWithoutHost(locale);
    return appConfig.tenantId === tenantId
      ? appConfig.umamiWebsiteId
      : undefined;
  } catch {
    return undefined;
  }
}
