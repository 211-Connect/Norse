import {
  isRadiusMatch,
  UNLOCATED_VALUES,
  type RadiusMatch,
  searchDistance,
  type Unlocated,
} from '@/types/areaSearch';

export type AreaSettingsSource = {
  radiusMatch?: unknown;
  unlocatedInAreaSearch?: unknown;
  defaultRadius?: unknown;
};

const NO_RADIUS = '0';

const isUnlocated = (value: unknown): value is Unlocated =>
  (UNLOCATED_VALUES as readonly unknown[]).includes(value);

export function areaSettingsOf(search: AreaSettingsSource | null | undefined): {
  radiusMatch?: RadiusMatch;
  unlocated?: Unlocated;
} {
  const settings: { radiusMatch?: RadiusMatch; unlocated?: Unlocated } = {};
  if (isRadiusMatch(search?.radiusMatch))
    settings.radiusMatch = search.radiusMatch;
  if (isUnlocated(search?.unlocatedInAreaSearch)) {
    settings.unlocated = search.unlocatedInAreaSearch;
  }
  return settings;
}

export function addAreaSettings(
  outgoing: URLSearchParams,
  search: AreaSettingsSource | null | undefined,
): void {
  if (!outgoing.get('region')) return;
  const { radiusMatch, unlocated } = areaSettingsOf(search);
  if (radiusMatch && !outgoing.has('radius_match'))
    outgoing.set('radius_match', radiusMatch);
  if (unlocated && !outgoing.has('unlocated'))
    outgoing.set('unlocated', unlocated);
}

const isPointSearchWithoutDistance = (outgoing: URLSearchParams) =>
  outgoing.has('coords') &&
  !outgoing.get('region') &&
  !outgoing.has('distance');

function defaultMiles(search: AreaSettingsSource | null | undefined): string {
  const miles = searchDistance(
    String(search?.defaultRadius ?? '').trim(),
    false,
  );
  return miles ? String(miles) : NO_RADIUS;
}

export function addDefaultDistance(
  outgoing: URLSearchParams,
  search: AreaSettingsSource | null | undefined,
): void {
  if (!isPointSearchWithoutDistance(outgoing)) return;
  outgoing.set('distance', defaultMiles(search));
}

export function addAddressDistance(
  outgoing: URLSearchParams,
  search: AreaSettingsSource | null | undefined,
): void {
  if (!outgoing.get('query') || outgoing.get('town') === 'off') return;
  outgoing.set('address_distance', defaultMiles(search));
}

export function addChosenDistance(
  outgoing: URLSearchParams,
  chosen: string,
): void {
  if (!isPointSearchWithoutDistance(outgoing)) return;
  const miles = searchDistance(chosen.trim(), false);
  if (miles) outgoing.set('distance', String(miles));
}
