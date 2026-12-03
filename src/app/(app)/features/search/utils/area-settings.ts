import {
  isAreaMatch,
  UNLOCATED_VALUES,
  type AreaMatch,
  type Unlocated,
} from '@/types/areaSearch';

export type AreaSettingsSource = {
  areaMatch?: unknown;
  unlocatedInAreaSearch?: unknown;
  defaultRadius?: unknown;
};

const isUnlocated = (value: unknown): value is Unlocated =>
  (UNLOCATED_VALUES as readonly unknown[]).includes(value);

export function areaSettingsOf(search: AreaSettingsSource | null | undefined): {
  areaMatch?: AreaMatch;
  unlocated?: Unlocated;
} {
  const settings: { areaMatch?: AreaMatch; unlocated?: Unlocated } = {};
  if (isAreaMatch(search?.areaMatch)) settings.areaMatch = search.areaMatch;
  if (isUnlocated(search?.unlocatedInAreaSearch)) {
    settings.unlocated = search.unlocatedInAreaSearch;
  }
  return settings;
}

export function areaSettingsForQuery(
  search: AreaSettingsSource | null | undefined,
  v2: boolean,
): { areaMatch?: AreaMatch; unlocated?: Unlocated } {
  if (v2) return areaSettingsOf(search);
  return {
    areaMatch: search?.areaMatch as AreaMatch | undefined,
    unlocated: search?.unlocatedInAreaSearch as Unlocated | undefined,
  };
}

export function addAreaSettings(
  outgoing: URLSearchParams,
  search: AreaSettingsSource | null | undefined,
): void {
  if (!outgoing.get('region')) return;
  const { areaMatch, unlocated } = areaSettingsOf(search);
  if (areaMatch && !outgoing.has('area_match'))
    outgoing.set('area_match', areaMatch);
  if (unlocated && !outgoing.has('unlocated'))
    outgoing.set('unlocated', unlocated);
}
