import { isValidLocale } from '@/payload/i18n/locales';

import type { cachePins } from '../../../shared/services/search-pins-service';
import type { AreaSettingsSource } from '../utils/area-settings';
import type { SearchPin } from '../utils/map-pins';
import type { GroupingSource } from './v2-grouping';

import { resolveV2HostTenant, type V2HostConfig } from './v2-host-tenant';
import {
  buildPinsUrl,
  isPinsBody,
  isWholeDirectoryCall,
  toSearchPins,
} from './v2-pins';
import { buildV2Headers } from './v2-request';

const BROWSER_CACHE_SECONDS = 60 * 60;
const PINS_TIMEOUT_MS = 20_000;

export type V2PinsLog = {
  warn: (
    fields: { reason: string; status: number; dropped?: number },
    message: string,
  ) => void;
};

export type V2PinsUpstreamDeps = {
  fetch: typeof fetch;
  apiUrl: string | undefined;
  getApiKey: (tenantId: string) => Promise<string | null | undefined>;
  timeoutMs?: number;
  log: V2PinsLog;
};

type V2PinsTenant = {
  tenantId: string;
  search?: (AreaSettingsSource & GroupingSource) | null;
};

type V2PinsAnswer = { pins: SearchPin[]; storable: boolean };

const isStorable = (response: Response) =>
  !response.headers.get('cache-control')?.includes('no-store');

async function readV2Pins(
  incoming: URLSearchParams,
  tenant: V2PinsTenant,
  deps: V2PinsUpstreamDeps,
): Promise<V2PinsAnswer | null> {
  const fail = (reason: string, status: number) => {
    deps.log.warn({ reason, status }, 'v2 pins call failed');
    return null;
  };
  if (!deps.apiUrl) return fail('no_api_url', 0);

  let upstream: Response;
  try {
    upstream = await deps.fetch(
      buildPinsUrl(deps.apiUrl, incoming, tenant.tenantId, tenant.search),
      {
        headers: buildV2Headers(await deps.getApiKey(tenant.tenantId)),
        cache: 'no-store',
        signal: AbortSignal.timeout(deps.timeoutMs ?? PINS_TIMEOUT_MS),
      },
    );
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    return fail(
      name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'network',
      0,
    );
  }
  if (!upstream.ok) return fail('status', upstream.status);

  const body = await upstream.json().catch(() => null);
  if (!isPinsBody(body)) return fail('invalid_body', upstream.status);
  const sent = (body as { pins: unknown[] }).pins.length;
  const pins = toSearchPins(body);
  const dropped = sent - pins.length;
  if (dropped > 0) {
    deps.log.warn(
      { reason: 'unusable_pins', status: upstream.status, dropped },
      'v2 pins dropped unusable pins',
    );
  }
  if (sent > 0 && pins.length === 0) return null;
  return { pins, storable: isStorable(upstream) };
}

export async function fetchV2Pins(
  incoming: URLSearchParams,
  tenant: V2PinsTenant,
  deps: V2PinsUpstreamDeps,
): Promise<SearchPin[] | null> {
  return (await readV2Pins(incoming, tenant, deps))?.pins ?? null;
}

function wholeDirectoryPins(
  incoming: URLSearchParams,
  locale: string,
  tenant: V2PinsTenant,
  deps: PinsHandlerDeps,
): Promise<SearchPin[] | null> {
  let answer: V2PinsAnswer | null = null;
  return deps.cachePins(
    buildPinsUrl('', incoming, tenant.tenantId, tenant.search),
    locale,
    tenant.tenantId,
    async () => {
      answer = await readV2Pins(incoming, tenant, deps);
      return answer?.pins ?? null;
    },
    {},
    () => answer?.storable === true,
  );
}

export type PinsHandlerDeps = V2PinsUpstreamDeps & {
  getConfig: (locale: string) => Promise<V2HostConfig>;
  findV1Pins: (
    params: Record<string, unknown>,
    locale: string,
    tenantId: string,
  ) => Promise<unknown>;
  cachePins: typeof cachePins;
  parseQuery: (search: string) => Record<string, unknown>;
};

export async function handlePinsRequest(
  request: { nextUrl: { search: string; searchParams: URLSearchParams } },
  deps: PinsHandlerDeps,
): Promise<{
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}> {
  const isV2 = request.nextUrl.searchParams.get('v2') === '1';
  const params = deps.parseQuery(request.nextUrl.search);
  const locale = params.locale;

  if (typeof locale !== 'string' || !isValidLocale(locale)) {
    return { status: 400, body: { error: 'Invalid locale' } };
  }

  if (isV2) {
    const host = await resolveV2HostTenant(locale, {
      getConfig: deps.getConfig,
      isValidLocale,
    });
    if (!host.ok) {
      return { status: host.status, body: { error: host.error } };
    }
  }

  const appConfig = await deps.getConfig(locale);

  if (!appConfig.i18n.locales.includes(locale)) {
    return { status: 404, body: { error: 'Not found' } };
  }

  const findV2Pins = () => {
    const incoming = request.nextUrl.searchParams;
    return isWholeDirectoryCall(incoming)
      ? wholeDirectoryPins(incoming, locale, appConfig, deps)
      : fetchV2Pins(incoming, appConfig, deps);
  };

  const pins = isV2
    ? await findV2Pins()
    : await deps.findV1Pins(params, locale, appConfig.tenantId);

  if (!pins) {
    return { status: 502, body: { error: 'Pins unavailable' } };
  }
  return {
    status: 200,
    body: { pins },
    headers: {
      'Cache-Control': `private, max-age=${BROWSER_CACHE_SECONDS}`,
    },
  };
}
