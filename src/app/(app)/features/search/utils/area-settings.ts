import {
  isRadiusMatch,
  UNLOCATED_VALUES,
  type RadiusMatch,
  type Unlocated,
} from '@/types/areaSearch';

export type AreaSettingsSource = {
  radiusMatch?: unknown;
  unlocatedInAreaSearch?: unknown;
  defaultRadius?: unknown;
};

const NO_RADIUS = '0';
const WHOLE_MILES = /^\d+$/;

const isUnlocated = (value: unknown): value is Unlocated =>
  (UNLOCATED_VALUES as readonly unknown[]).includes(value);

export function areaSettingsOf(search: AreaSettingsSource | null | undefined): {
  radiusMatch?: RadiusMatch;
  unlocated?: Unlocated;
} {
  const settings: { radiusMatch?: RadiusMatch; unlocated?: Unlocated } = {};
  if (isRadiusMatch(search?.radiusMatch)) settings.radiusMatch = search.radiusMatch;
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

export function addDefaultDistance(
  outgoing: URLSearchParams,
  search: AreaSettingsSource | null | undefined,
): void {
  if (!outgoing.has('coords') || outgoing.get('region')) return;
  if (outgoing.has('distance')) return;
  const radius = String(search?.defaultRadius ?? '').trim();
  outgoing.set('distance', WHOLE_MILES.test(radius) ? radius : NO_RADIUS);
}
