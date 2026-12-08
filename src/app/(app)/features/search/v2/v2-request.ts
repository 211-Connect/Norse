import {
  addAreaSettings,
  type AreaSettingsSource,
} from '../utils/area-settings';
import { isV2Body, v2FilterPairs } from './v2-contract';
import { DEFAULT_V2_LOCALE } from './v2-host-tenant';

export const V2_FORWARD = [
  'query',
  'needs',
  'passed_needs',
  'urgency',
  'clarify',
  'location',
  'coords',
  'distance',
  'taxonomy',
  'page',
  'sort',
  'limit',
] as const;

export const V2_ROUTE_TIMEOUT_MS = 6000;

export function v2ParamValue(
  incoming: Pick<URLSearchParams, 'get'>,
  key: string,
): string | null {
  const code = taxonomyLinkCode(incoming);
  if (code === null) return incoming.get(key);
  if (key === 'query') return null;
  if (key === 'taxonomy') return code;
  return incoming.get(key);
}

export function taxonomyLinkCode(
  incoming: Pick<URLSearchParams, 'get'>,
): string | null {
  if (incoming.get('query_type') !== 'taxonomy') return null;
  if (incoming.get('taxonomy')?.trim()) return null;
  const code =
    incoming.get('query')?.trim() || incoming.get('searchTerm')?.trim();
  return code || null;
}

export function v2ApiPath(
  tenantId: string | undefined,
  callString: string,
  limit?: number,
  locale?: string,
): string {
  let path = `/api/v2-search?tenant_id=${encodeURIComponent(tenantId ?? '')}`;
  if (limit !== undefined && Number.isInteger(limit) && limit > 0) {
    path += `&limit=${limit}`;
  }
  if (locale) path += `&locale=${encodeURIComponent(locale)}`;
  if (callString) path += `&${callString}`;
  return path;
}

export function withLocale(
  incoming: URLSearchParams,
  locale?: string,
): URLSearchParams {
  const params = new URLSearchParams(incoming);
  if (locale) params.set('locale', locale);
  return params;
}

export function buildV2Url(
  apiUrl: string,
  incoming: Pick<URLSearchParams, 'get'> &
    Partial<Pick<URLSearchParams, 'entries'>>,
  tenantId: string,

  areaSettings?: AreaSettingsSource | null,
): string {
  const outgoing = new URLSearchParams();
  for (const key of V2_FORWARD) {
    const value = v2ParamValue(incoming, key);
    if (value) outgoing.set(key, value);
  }

  if (incoming.entries) {
    for (const [key, value] of v2FilterPairs({
      entries: incoming.entries.bind(incoming),
    })) {
      outgoing.append(key, value);
    }
  }
  addAreaSettings(outgoing, areaSettings);
  outgoing.set('tenant_id', tenantId);
  outgoing.set('locale', incoming.get('locale') || DEFAULT_V2_LOCALE);
  return `${apiUrl}/v2/search?${outgoing}`;
}

export function buildV2Headers(
  tenantApiKey?: string | null,
): Record<string, string> {
  return tenantApiKey ? { 'x-api-key': tenantApiKey } : {};
}

export async function relayV2Response(
  upstream: Response | null,
): Promise<{ status: number; body: unknown }> {
  if (upstream?.ok) {
    try {
      const body: unknown = await upstream.json();
      if (isV2Body(body)) return { status: 200, body };
    } catch {
      return relayV2Response(null);
    }
    return relayV2Response(null);
  }
  if (upstream && upstream.status >= 400 && upstream.status < 500) {
    const text = await upstream.text().catch(() => '');
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      body = undefined;
    }
    return {
      status: upstream.status,
      body: body ?? { error: 'v2 search failed', status: upstream.status },
    };
  }
  return {
    body: { error: 'v2 search failed', status: upstream?.status ?? 0 },
    status: 502,
  };
}
