import { createLogger } from '@/lib/logger';
import { isValidLocale } from '@/payload/i18n/locales';

import { searchNavHeaders } from '@/app/(app)/shared/lib/nav-from/nav-from';

import { resolveV2HostTenant, type V2HostConfig } from './v2-host-tenant';
import {
  buildV2Headers,
  buildV2Url,
  relayV2Response,
  V2_ROUTE_TIMEOUT_MS,
  V2_SEARCH_ID_HEADER,
  V2_VISITOR_SEARCH_HEADER,
} from './v2-request';
import { recordV2Search } from './v2-telemetry';

const log = createLogger('v2-search');

export type V2SearchDeps = {
  fetch: typeof fetch;
  getConfig: (locale: string) => Promise<V2HostConfig>;
  getApiKey: (tenantId: string) => Promise<string | null | undefined>;
  apiUrl: string | undefined;
  timeoutMs?: number;
  isDenied: () => Promise<boolean>;
  /**
   * The visitor's context headers for Norse-API's `search` event (docs/analytics-context-headers.md):
   * session, surface, `utm_source`, Umami website, `x-user-coords`. Called only for a search the visitor
   * sees.
   */
  analyticsHeaders?: (
    tenantId: string,
    locale: string,
  ) => Promise<Record<string, string>>;
};

/**
 * Headers for Norse-API's `search` event, only for a call the page marks as a search the visitor sees
 * (`x-norse-search: visitor`). Any other call (a prefetch, the crisis check, a lookup) goes without them:
 * with no `x-surface`, Norse-API treats it as Norse's own job and records nothing (docs/analytics-events.md).
 */
async function searchEventHeaders(
  requestHeaders: Pick<Headers, 'get'> | undefined,
  tenantId: string,
  locale: string,
  deps: V2SearchDeps,
): Promise<Record<string, string>> {
  if (requestHeaders?.get(V2_VISITOR_SEARCH_HEADER) !== 'visitor') return {};
  const context = await deps
    .analyticsHeaders?.(tenantId, locale)
    .catch(() => undefined);
  return {
    ...context,
    ...searchNavHeaders(
      requestHeaders.get('x-parent-request-id') ?? undefined,
      requestHeaders.get('x-refinement-type') ?? undefined,
    ),
  };
}

export async function handleV2SearchRequest(
  request: {
    nextUrl: { searchParams: URLSearchParams };
    headers?: Pick<Headers, 'get'>;
  },
  deps: V2SearchDeps,
): Promise<Response> {
  if (await deps.isDenied()) {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }
  const incoming = request.nextUrl.searchParams;
  const host = await resolveV2HostTenant(incoming.get('locale'), {
    getConfig: deps.getConfig,
    isValidLocale,
  });
  if (!host.ok) {
    return Response.json({ error: host.error }, { status: host.status });
  }
  if (!deps.apiUrl) {
    return Response.json(
      { error: 'API_URL is not configured' },
      { status: 500 },
    );
  }

  const apiKey = await deps.getApiKey(host.tenantId).catch(() => null);
  if (!apiKey) {
    log.warn({ reason: 'no_api_key' }, 'v2 search has no tenant API key');
    const failed = await relayV2Response(null);
    return Response.json(failed.body, { status: failed.status });
  }

  const eventHeaders = await searchEventHeaders(
    request.headers,
    host.tenantId,
    host.locale,
    deps,
  );
  const upstream = await deps
    .fetch(buildV2Url(deps.apiUrl, incoming, host.tenantId, host.search), {
      headers: { ...buildV2Headers(apiKey), ...eventHeaders },
      cache: 'no-store',
      signal: AbortSignal.timeout(deps.timeoutMs ?? V2_ROUTE_TIMEOUT_MS),
    })
    .catch(() => null);
  const { status, body } = await relayV2Response(upstream);
  recordV2Search(body, incoming, host.search);
  // The searchId the page needs for its result clicks (docs/nav-from.md). Only for a search the visitor
  // sees: no event was recorded for any other call, so its id would point to a search no row holds.
  const searchId =
    status === 200 && eventHeaders['x-surface']
      ? upstream?.headers.get(V2_SEARCH_ID_HEADER)
      : null;
  return Response.json(body, {
    status,
    ...(searchId && { headers: { [V2_SEARCH_ID_HEADER]: searchId } }),
  });
}
