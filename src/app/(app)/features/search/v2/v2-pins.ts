import { formatAddressForDisplay } from '@/app/(app)/shared/lib/utils';

import {
  addAreaSettings,
  type AreaSettingsSource,
} from '../utils/area-settings';

import { DEFAULT_V2_LOCALE } from './v2-host-tenant';
import { addGrouping, type GroupingSource } from './v2-grouping';
import { v2CallString } from './v2-seed';

import type { SearchPin } from '../utils/map-pins';

export const PINS_FORWARD = [
  'query',
  'other',
  'needs',
  'taxonomy',
  'location',
  'coords',
  'distance',
  'region',
  'area_match',
  'unlocated',
  'age',
  'organization_id',
  'geo_type',
  'relevance_cutoff',
] as const;

const FILTER_ROOT = 'filters';

const rootOf = (key: string) => key.split('[')[0];

export function pinsCallString(
  params: Pick<URLSearchParams, 'entries'>,
): string {
  const picked: [string, string][] = [];
  for (const [key, value] of params.entries()) {
    if (!value) continue;
    if (
      (PINS_FORWARD as readonly string[]).includes(key) ||
      rootOf(key) === FILTER_ROOT
    ) {
      picked.push([key, value]);
    }
  }
  picked.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return new URLSearchParams(picked).toString();
}

export function buildPinsUrl(
  apiUrl: string,
  incoming: Pick<URLSearchParams, 'entries' | 'get'>,
  tenantId: string,
  areaSettings?: (AreaSettingsSource & GroupingSource) | null,
): string {
  const outgoing = new URLSearchParams(pinsCallString(incoming));
  addAreaSettings(outgoing, areaSettings);
  addGrouping(outgoing, areaSettings);
  outgoing.set('tenant_id', tenantId);
  outgoing.set('locale', incoming.get('locale') || DEFAULT_V2_LOCALE);
  return `${apiUrl}/v2/search/pins?${outgoing}`;
}

export type V2Pin = {
  id: string;
  service_at_location_id: string | null;
  service_id?: string | null;
  name: string | null;
  physical_address: Record<string, string | null | undefined> | null;
  coordinates: [number, number];
};

export type V2PinsResponse = {
  total: number;
  truncated: boolean;
  pins: V2Pin[];
};

const isCoordinate = (c: unknown): c is [number, number] =>
  Array.isArray(c) &&
  c.length === 2 &&
  c.every((n) => typeof n === 'number' && Number.isFinite(n));

export function usablePins(
  response: Partial<V2PinsResponse> | null | undefined,
): V2Pin[] {
  const pins = Array.isArray(response?.pins) ? response.pins : [];
  return pins.filter(
    (p) => p && typeof p.id === 'string' && isCoordinate(p.coordinates),
  );
}

export function toSearchPins(
  response: Partial<V2PinsResponse> | null | undefined,
): SearchPin[] {
  return usablePins(response).map((pin) => ({
    id: pin.id,
    resourceId: pin.service_at_location_id ?? pin.id,
    ...(typeof pin.service_id === 'string' && { serviceId: pin.service_id }),
    name: pin.name,
    address: formatAddressForDisplay(pin.physical_address),
    coordinates: pin.coordinates,
  }));
}

export function pinsCallEnabled({
  query,
  tenantId,
  showAllResultsOnMap,
}: {
  query: string;
  tenantId: string | undefined;
  showAllResultsOnMap: boolean;
}): boolean {
  return Boolean(query && tenantId && showAllResultsOnMap);
}

export function v2PinsPageQuery(
  params: Pick<URLSearchParams, 'get' | 'entries'>,
  {
    query,
    tenantId,
    locale,
    showAllResultsOnMap,
  }: {
    query: string;
    tenantId: string | undefined;
    locale: string;
    showAllResultsOnMap: boolean;
  },
): string | null {
  if (!pinsCallEnabled({ query, tenantId, showAllResultsOnMap })) return null;
  const call = pinsCallString(new URLSearchParams(v2CallString(params)));
  return `v2=1&${call}&locale=${encodeURIComponent(locale)}`;
}

export const isPinsBody = (body: unknown): boolean =>
  typeof body === 'object' &&
  body !== null &&
  Array.isArray((body as { pins?: unknown }).pins);
