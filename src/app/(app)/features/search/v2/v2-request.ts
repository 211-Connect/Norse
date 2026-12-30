import { isSortOption } from '../../../shared/utils/getSortOption';
import { SEARCH_SLOTS } from '../intent/slots';
import {
  addAreaSettings,
  addDefaultDistance,
  type AreaSettingsSource,
} from '../utils/area-settings';
import { keepOneArea } from '../utils/radius';
import { isV2Body, v2FilterPairs } from './v2-contract';
import { DEFAULT_V2_LOCALE } from './v2-host-tenant';
import { addGrouping, type GroupingSource } from './v2-grouping';

export const V2_FORWARD = [
  'query',
  'needs',
  'not_needed',
  'unanswered',
  'passed_needs',
  'urgency',
  'crisis',
  'clarify',
  'location',
  'coords',
  'distance',
  'town',
  'autocorrect',
  'taxonomy',
  'page',
  'sort',
  'limit',
  'include_pins',
  'tabs',
  'need_tab',
  'relevance_cutoff',
] as const;

const NEED_TAB_KEY = /^(all_results|all_needs|N-[A-Z]{2,4})$/;

export const V2_ROUTE_TIMEOUT_MS = 6000;

/**
 * Set by the page on a `/api/v2-search` call whose results the visitor sees (`visitor`); the route then
 * sends the visitor's context so Norse-API records a `search` event. Calls without it record none.
 */
export const V2_VISITOR_SEARCH_HEADER = 'x-norse-search';

/** Norse-API's id of the search (`x-search-id`), relayed by `/api/v2-search` to the page. */
export const V2_SEARCH_ID_HEADER = 'x-search-id';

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

const URGENCY = ['U-0', 'U-1', 'U-2', 'U-3', 'U-4', 'U-X'];
const CRISIS = ['yes', 'no', 'unanswered', 'declined'];
const CLARIFY = ['auto', 'never'];
const RELEVANCE_CUTOFF = ['on', 'loose', 'off'];
const MAX_LIMIT = 300;
const WHOLE_NUMBER = /^\d+$/;

const oneOf = (allowed: string[], value: string) =>
  allowed.includes(value) ? value : null;

function validLimit(raw: string | null): number | null {
  if (!raw || !WHOLE_NUMBER.test(raw) || Number(raw) < 1) return null;
  return Math.min(Number(raw), MAX_LIMIT);
}

function validCoords(raw: string): string | null {
  const parts = raw.split(',');
  if (parts.length !== 2 || parts.some((p) => p.trim() === '')) return null;
  const [lon, lat] = parts.map(Number);
  return Math.abs(lon) <= 180 && Math.abs(lat) <= 90 ? raw : null;
}

const NEED_CODE_SLOTS = {
  needs: SEARCH_SLOTS.needs,
  not_needed: SEARCH_SLOTS.notNeeded,
  passed_needs: SEARCH_SLOTS.passedNeeds,
  unanswered: SEARCH_SLOTS.unanswered,
};

function validNeedCodes(
  key: keyof typeof NEED_CODE_SLOTS,
  value: string,
): string | null {
  const codes = NEED_CODE_SLOTS[key].decode({
    raw: { [key]: value },
    parsed: {},
  });
  return codes ? codes.join(',') : null;
}

export function validV2Value(
  key: (typeof V2_FORWARD)[number],
  raw: string,
  limit: number | null,
): string | null {
  switch (key) {
    case 'needs':
    case 'not_needed':
    case 'passed_needs':
    case 'unanswered':
      return validNeedCodes(key, raw);
    case 'urgency':
      return oneOf(URGENCY, raw);
    case 'crisis':
      return oneOf(CRISIS, raw);
    case 'clarify':
      return oneOf(CLARIFY, raw);
    case 'sort':
      return isSortOption(raw) ? raw : null;
    case 'town':
    case 'autocorrect':
      return raw === 'off' ? raw : null;
    case 'include_pins':
      return raw === 'true' ? raw : null;
    case 'relevance_cutoff':
      return oneOf(RELEVANCE_CUTOFF, raw);
    case 'tabs':
      return raw === 'need' ? raw : null;
    case 'need_tab':
      return NEED_TAB_KEY.test(raw) ? raw : null;
    case 'distance':
      return WHOLE_NUMBER.test(raw) ? raw : null;
    case 'coords':
      return validCoords(raw);
    case 'limit':
      return limit === null ? null : String(limit);
    case 'page':
      return WHOLE_NUMBER.test(raw) && Number(raw) >= 1 ? raw : null;
    default:
      return raw;
  }
}

export function withLocale(
  incoming: Pick<URLSearchParams, 'get' | 'entries'>,
  locale: string | undefined,
): Pick<URLSearchParams, 'get' | 'entries'> {
  return {
    get: (key) => (key === 'locale' && locale ? locale : incoming.get(key)),
    entries: () => incoming.entries(),
  };
}

function toApiPoint(outgoing: URLSearchParams) {
  const coords = outgoing.get('coords');
  if (!coords) return;
  const [lng, lat] = coords.split(',');
  outgoing.delete('coords');
  outgoing.set('lat', lat);
  outgoing.set('lng', lng);
}

function toApiNotNeeded(outgoing: URLSearchParams) {
  const passed = outgoing.get('passed_needs');
  if (!passed) return;
  const codes = [outgoing.get('not_needed'), passed]
    .filter(Boolean)
    .join(',')
    .split(',');
  outgoing.delete('passed_needs');
  outgoing.set('not_needed', [...new Set(codes)].join(','));
}

export function toApiNames(outgoing: URLSearchParams) {
  toApiPoint(outgoing);
  toApiNotNeeded(outgoing);
  if (outgoing.get('crisis') === 'declined') outgoing.set('crisis', 'no');
}

export function buildV2Url(
  apiUrl: string,
  incoming: Pick<URLSearchParams, 'get'> &
    Partial<Pick<URLSearchParams, 'entries'>>,
  tenantId: string,

  areaSettings?: (AreaSettingsSource & GroupingSource) | null,
): string {
  const outgoing = new URLSearchParams();
  const limit = validLimit(v2ParamValue(incoming, 'limit'));
  for (const key of V2_FORWARD) {
    const raw = v2ParamValue(incoming, key);
    const value = raw ? validV2Value(key, raw, limit) : null;
    if (value) outgoing.set(key, value);
  }

  if (incoming.entries) {
    for (const [key, value] of v2FilterPairs({
      entries: incoming.entries.bind(incoming),
    })) {
      outgoing.append(key, value);
    }
  }
  keepOneArea(outgoing);
  addDefaultDistance(outgoing, areaSettings);
  addAreaSettings(outgoing, areaSettings);
  addGrouping(outgoing, areaSettings);
  toApiNames(outgoing);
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
