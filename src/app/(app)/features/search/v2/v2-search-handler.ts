import type { RouteDecision } from '@/lib/arcjet-page';
import { createLogger } from '@/lib/logger';
import { isValidLocale } from '@/payload/i18n/locales';

import {
  DEFAULT_V2_LOCALE,
  resolveV2HostTenant,
  type V2HostConfig,
} from './v2-host-tenant';
import {
  buildV2Headers,
  buildV2Url,
  relayV2Response,
  V2_ROUTE_TIMEOUT_MS,
} from './v2-request';
import { recordV2Search } from './v2-telemetry';
import { ownSearchIdOf, v2VisitorHeaders } from './v2-visitor-headers';

const log = createLogger('v2-search');

export type V2SearchDeps = {
  fetch: typeof fetch;
  getConfig: (locale: string) => Promise<V2HostConfig>;
  getApiKey: (tenantId: string) => Promise<string | null | undefined>;
  apiUrl: string | undefined;
  timeoutMs?: number;
  decide: () => Promise<RouteDecision>;
};

export async function handleV2SearchRequest(
  request: {
    nextUrl: { searchParams: URLSearchParams };
    headers?: Pick<Headers, 'get'>;
  },
  deps: V2SearchDeps,
): Promise<Response> {
  const { denied, botVerdict } = await deps.decide();
  if (denied) {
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

  const visitor = await v2VisitorHeaders(
    host.tenantId,
    incoming.get('locale') || DEFAULT_V2_LOCALE,
    {
      searchId: request.headers?.get('x-parent-request-id') ?? undefined,
      refinementType: request.headers?.get('x-refinement-type') ?? undefined,
    },
    botVerdict,
  );
  const upstream = await deps
    .fetch(buildV2Url(deps.apiUrl, incoming, host.tenantId, host.search), {
      headers: { ...buildV2Headers(apiKey), ...visitor },
      cache: 'no-store',
      signal: AbortSignal.timeout(deps.timeoutMs ?? V2_ROUTE_TIMEOUT_MS),
    })
    .catch(() => null);
  const { status, body } = await relayV2Response(upstream);
  recordV2Search(body, incoming, host.search);
  const searchId = upstream ? ownSearchIdOf(upstream.headers) : undefined;
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      ...(searchId && { 'x-search-id': searchId }),
    },
  });
}
