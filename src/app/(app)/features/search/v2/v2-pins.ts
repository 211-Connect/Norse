import { formatAddressForDisplay } from '@/app/(app)/shared/lib/utils';

import {
  addAreaSettings,
  addDefaultDistance,
  type AreaSettingsSource,
} from '../utils/area-settings';
import { keepOneArea } from '../utils/radius';

import { DEFAULT_V2_LOCALE } from './v2-host-tenant';
import { addGrouping, type GroupingSource } from './v2-grouping';
import { V2_FORWARD, toApiNames, validV2Value } from './v2-request';
import { v2CallString } from './v2-seed';

import type { V2Response } from './v2-contract';
import type { SearchPin } from '../utils/map-pins';

const PAGING_KEYS: readonly string[] = [
  'page',
  'sort',
  'limit',
  'include_pins',
  'tabs',
];

const PINS_ONLY_KEYS = [
  'other',
  'region',
  'radius_match',
  'unlocated',
  'age',
  'organization_id',
  'organization_name',
  'geo_type',
] as const;

export const PINS_FORWARD: readonly string[] = [
  ...V2_FORWARD.filter((key) => !PAGING_KEYS.includes(key)),
  ...PINS_ONLY_KEYS,
];

const FILTER_ROOT = 'filters';

const rootOf = (key: string) => key.split('[')[0];

export function pinsCallString(
  params: Pick<URLSearchParams, 'entries'>,
): string {
  const picked: [string, string][] = [];
  for (const [key, value] of params.entries()) {
    if (!value.trim()) continue;
    if (PINS_FORWARD.includes(key) || rootOf(key) === FILTER_ROOT) {
      picked.push([key, value]);
    }
  }
  picked.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return new URLSearchParams(picked).toString();
}

function dropInvalid(params: URLSearchParams) {
  for (const key of V2_FORWARD) {
    const raw = params.get(key);
    if (!raw) continue;
    const value = validV2Value(key, raw, null);
    if (value) params.set(key, value);
    else params.delete(key);
  }
}

export function buildPinsUrl(
  apiUrl: string,
  incoming: Pick<URLSearchParams, 'entries' | 'get'>,
  tenantId: string,
  areaSettings?: (AreaSettingsSource & GroupingSource) | null,
): string {
  const outgoing = new URLSearchParams(pinsCallString(incoming));
  dropInvalid(outgoing);
  keepOneArea(outgoing);
  addDefaultDistance(outgoing, areaSettings);
  addAreaSettings(outgoing, areaSettings);
  addGrouping(outgoing, areaSettings);
  toApiNames(outgoing);
  outgoing.set('tenant_id', tenantId);
  outgoing.set('locale', incoming.get('locale') || DEFAULT_V2_LOCALE);
  return `${apiUrl}/v2/search/pins?${outgoing}`;
}

export type V2Pin = {
  id: string;
  service_at_location_id: string | null;
  name: string | null;
  physical_address: Record<string, string | null | undefined> | null;
  /** New shape (api change 14): the same `lat`/`lng` as a pin in the answer. */
  lat?: number;
  lng?: number;
  /** Old shape: `[lng, lat]`. Read only when `lat`/`lng` are absent. */
  coordinates?: [number, number];
  group_key?: string;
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

const pinCoordinates = (pin: V2Pin): [number, number] | null => {
  const fresh: unknown = [pin.lng, pin.lat];
  if (isCoordinate(fresh)) return fresh;
  return isCoordinate(pin.coordinates) ? pin.coordinates : null;
};

export function usablePins(
  response: Partial<V2PinsResponse> | null | undefined,
): V2Pin[] {
  const pins = Array.isArray(response?.pins) ? response.pins : [];
  return pins.filter(
    (p) => p && typeof p.id === 'string' && pinCoordinates(p) !== null,
  );
}

export function toSearchPins(
  response: Partial<V2PinsResponse> | null | undefined,
): SearchPin[] {
  return usablePins(response).map((pin) => ({
    id: pin.id,
    resourceId: pin.service_at_location_id ?? pin.id,
    name: pin.name,
    address: formatAddressForDisplay(pin.physical_address),
    coordinates: pinCoordinates(pin) as [number, number],
    ...(pin.group_key && { groupKey: pin.group_key }),
  }));
}

export function searchResponsePins(
  response: Pick<V2Response, 'pins'> | null | undefined,
): SearchPin[] | undefined {
  if (!Array.isArray(response?.pins)) return undefined;
  return response.pins
    .filter(
      (pin) =>
        pin && typeof pin.id === 'string' && isCoordinate([pin.lng, pin.lat]),
    )
    .map((pin) => ({
      id: pin.id,
      resourceId: pin.service_at_location_id ?? null,
      name: pin.name,
      address: '',
      coordinates: [pin.lng, pin.lat],
      ...(pin.group_key && { groupKey: pin.group_key }),
    }));
}

export function pinsCallEnabled({
  active,
  tenantId,
}: {
  active: boolean;
  tenantId: string | undefined;
}): boolean {
  return Boolean(active && tenantId);
}

export function v2PinsPageQuery(
  params: Pick<URLSearchParams, 'get' | 'entries'>,
  {
    active,
    tenantId,
    locale,
    tab,
  }: {
    active: boolean;
    tenantId: string | undefined;
    locale: string;
    tab?: string;
  },
): string | null {
  if (!pinsCallEnabled({ active, tenantId })) return null;
  const call = pinsCallString(
    new URLSearchParams(v2CallString(params, { tab })),
  );
  return `v2=1&${call}&locale=${encodeURIComponent(locale)}`;
}

export const isPinsBody = (body: unknown): boolean =>
  typeof body === 'object' &&
  body !== null &&
  Array.isArray((body as { pins?: unknown }).pins);
