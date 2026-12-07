import { withoutCrawlTrapKeys } from '@/lib/crawl-trap';

import { placeName, pickTownChanges } from '../v2/v2-typed-town';

import type { V2Changes, V2LocationUsed } from '../v2/v2-contract';

const DEFAULT_RADIUS_VALUES = [15, 30, 45];

export const regionTakesRadius = (region: string) =>
  /^(place|zip):/.test(region);

export function searchedRegion(
  region: string | null | undefined,
  distance: string | null | undefined,
  hasCoordinates: boolean,
): string | undefined {
  if (!region) return undefined;
  const asRadius =
    hasCoordinates && regionTakesRadius(region) && Number(distance) > 0;
  return asRadius ? undefined : region;
}

export function keepOneArea(outgoing: URLSearchParams): void {
  const region = outgoing.get('region');
  if (!region) return;
  if (
    searchedRegion(region, outgoing.get('distance'), outgoing.has('coords'))
  ) {
    outgoing.delete('distance');
    return;
  }
  for (const key of ['region', 'area_match', 'unlocated']) outgoing.delete(key);
  outgoing.set('town', 'off');
}

export function radiusValues(
  radiusOptions: { value?: number | null }[] | undefined,
  current: string | null | undefined,
): number[] {
  const configured = (radiusOptions ?? [])
    .map((option) => option.value)
    .filter((value): value is number => typeof value === 'number');
  const base = configured.length > 0 ? configured : DEFAULT_RADIUS_VALUES;
  const own = Number(current);
  return Number.isFinite(own) && own > 0 && own < 1000 && !base.includes(own)
    ? [...base, own].sort((a, b) => a - b)
    : base;
}

export type AreaControl = {
  region: string | null;
  place: string | null;
  options: string[];
  value: string;
  fromWords: V2LocationUsed['region'] | null;
};

export function areaControl({
  params,
  locationUsed,
  radiusOptions,
}: {
  params: Pick<URLSearchParams, 'get'>;
  locationUsed: V2LocationUsed | null | undefined;
  radiusOptions: { value?: number | null }[] | undefined;
}): AreaControl | null {
  const fromWords =
    locationUsed?.source === 'query' && !locationUsed.town_lookup_failed
      ? (locationUsed.region ?? null)
      : null;
  const region = fromWords?.id ?? params.get('region') ?? null;
  const hasPoint = fromWords
    ? Boolean(fromWords.centroid)
    : Boolean(params.get('coords'));
  const distance = fromWords ? null : params.get('distance');
  if (!region && !hasPoint) return null;

  const radii = () => radiusValues(radiusOptions, distance).map(String);
  const base = {
    region,
    fromWords,
    place: fromWords ? placeName(fromWords) : params.get('location'),
  };
  if (!region) {
    return { ...base, options: ['0', ...radii()], value: distance || '0' };
  }
  if (!hasPoint || !regionTakesRadius(region)) {
    return { ...base, options: ['in'], value: 'in' };
  }
  const value = Number(distance) > 0 ? String(Number(distance)) : 'in';
  return { ...base, options: ['in', ...radii()], value };
}

export function areaChanges(control: AreaControl, value: string): V2Changes {
  if (!control.region) return { distance: value };
  if (value === 'in') return { distance: null };
  const town = control.fromWords;
  if (!town?.centroid) return { distance: value, town: 'off' };
  return {
    ...pickTownChanges(town),
    coords: `${town.centroid.lng},${town.centroid.lat}`,
    distance: value,
  };
}

export function areaHref(
  pathname: string | null,
  searchParams: URLSearchParams | null | undefined,
  changes: V2Changes,
): string {
  const params = withoutCrawlTrapKeys(
    new URLSearchParams(searchParams?.toString()),
  );
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) params.delete(key);
    else params.set(key, String(value));
  }
  params.delete('page');
  return `${pathname ?? ''}?${params.toString()}`;
}
