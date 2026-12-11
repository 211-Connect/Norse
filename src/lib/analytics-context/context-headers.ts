import { cookies, headers } from 'next/headers';

import { SESSION_ID } from '@/app/(app)/shared/lib/constants';
import { getAppConfigWithoutHost } from '@/app/(app)/shared/utils/appConfig';

import { requestBotVerdict } from './bot-verdict';
import { encodeHeaderValue, readAnalyticsRequestContext } from './context';
import { USER_COORDS_COOKIE, userCoordsFromCookie } from './user-coords';

/** Norse-API headers this module sets (docs/analytics-context-headers.md). */
export type AnalyticsContextHeaders = Partial<
  Record<
    | 'x-session-id'
    | 'x-surface'
    | 'x-website-id'
    | 'x-utm-source'
    | 'x-referrer-host'
    | 'x-bot-verdict',
    string
  >
>;

/**
 * Context only Norse knows, for Norse-API's `search` and `resource_fetch` events (ISS-2922): the
 * visitor's session without the user's token, surface, the tenant's Umami website, `utm_source`, the
 * referring site and the Arcjet verdict. Norse-API trusts them only from Norse (ISS-2921).
 *
 * Add them where the call is made on a cache miss, never to a cache key: they differ per visitor.
 * Never throws: outside a request (warm-up jobs) or on any error it returns what it has, or nothing.
 */
export async function analyticsContextHeaders(
  tenantId: string,
  locale: string,
): Promise<AnalyticsContextHeaders> {
  let requestHeaders: Awaited<ReturnType<typeof headers>>;
  let cookieList: Awaited<ReturnType<typeof cookies>>;
  try {
    [requestHeaders, cookieList] = await Promise.all([headers(), cookies()]);
  } catch {
    // No request: a warm-up job or a script. Nothing to say about a visitor.
    return {};
  }

  const context = readAnalyticsRequestContext(requestHeaders);
  const sessionId = cookieList.get(SESSION_ID)?.value;
  const botVerdict = requestBotVerdict();
  const websiteId = await umamiWebsiteIdFor(tenantId, locale);

  return {
    ...(sessionId && { 'x-session-id': sessionId }),
    'x-surface': context.surface,
    ...(websiteId && { 'x-website-id': websiteId }),
    // Always percent-encoded; Norse-API decodes it (docs/analytics-context-headers.md).
    ...(context.utmSource && {
      'x-utm-source': encodeHeaderValue(context.utmSource),
    }),
    ...(context.referrerHost && { 'x-referrer-host': context.referrerHost }),
    ...(botVerdict && { 'x-bot-verdict': botVerdict }),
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
