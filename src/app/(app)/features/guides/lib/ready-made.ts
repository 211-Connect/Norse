import {
  bareRegionName,
  STATE_NAMES,
} from '@/app/(app)/features/landing-pages/lib/slugs';

import type {
  GuideArea,
  GuideAreaLookup,
  GuideReadyMadeCheck,
  GuidesData,
  ReadyMadeArea,
  SavedLocation,
} from './types';

/**
 * Ready-made guides and the visitor's area (docs/guides.md, "Ready-made
 * guides"). Pure: shared by the job, the pages and the tests.
 */

/** A region kind and name as a lookup key: `WA|county|pierce county`. */
export function areaNameKey(
  state: string,
  type: 'county' | 'place',
  name: string,
): string {
  const bare = bareRegionName(name)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
  return `${state.toUpperCase()}|${type}|${bare}`;
}

/** One county or city of a state, as Norse-API's state list has it. */
export type StateRegionLike = {
  id: string;
  type: 'county' | 'place';
  name: string;
  state: string;
  county_id?: string | null;
};

/**
 * The closest listed area for every county and city of the given states:
 * the region itself when listed, a city's county, else its state. A name
 * two regions of a state share with different answers is left out.
 */
export function buildAreaLookup(
  areas: readonly GuideArea[],
  stateRegions: readonly StateRegionLike[],
): GuideAreaLookup {
  const listed = new Set(areas.map((area) => area.id));
  const byId: Record<string, string> = {};
  const byName: Record<string, string> = {};
  const clashes = new Set<string>();

  for (const region of stateRegions) {
    const state = `state:${region.state}`;
    const best = listed.has(region.id)
      ? region.id
      : region.type === 'place' &&
          region.county_id &&
          listed.has(region.county_id)
        ? region.county_id
        : listed.has(state)
          ? state
          : null;
    if (!best) continue;
    if (best !== region.id) byId[region.id] = best;

    const key = areaNameKey(region.state, region.type, region.name);
    if (clashes.has(key)) continue;
    if (key in byName && byName[key] !== best) {
      delete byName[key];
      clashes.add(key);
      continue;
    }
    byName[key] = best;
  }
  return { byId, byName };
}

const STATE_CODES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(STATE_NAMES).map(([code, name]) => [name.toLowerCase(), code]),
);

/**
 * The listed area for the visitor's saved search location, or null: the
 * picked area when listed, else the lookup by region id, else by the city
 * and then the county name an address search saved (in the saved state).
 */
export function visitorAreaId(
  saved: SavedLocation,
  areas: readonly GuideArea[],
  lookup: GuideAreaLookup | null,
): string | null {
  const listed = new Set(areas.map((area) => area.id));
  const regionId = saved.regionId?.trim();
  if (regionId) {
    if (listed.has(regionId)) return regionId;
    const found = lookup?.byId[regionId];
    if (found && listed.has(found)) return found;
  }
  if (!lookup) return null;

  const state = STATE_CODES[saved.region?.trim().toLowerCase() ?? ''];
  if (!state) return null;
  for (const [type, name] of [
    ['place', saved.place],
    ['county', saved.district],
  ] as const) {
    if (!name?.trim()) continue;
    const found = lookup.byName[areaNameKey(state, type, name)];
    if (found && listed.has(found)) return found;
  }
  return null;
}

/**
 * The listed areas that have ready-made guides, in the areas' order, each
 * with its published guides in the guides' order.
 */
export function readyMadeAreas(
  check: GuideReadyMadeCheck | null,
  data: GuidesData,
): ReadyMadeArea[] {
  if (!check) return [];
  const guideOrder = new Map(data.guides.map((guide, i) => [guide.id, i]));
  const byArea = new Map<string, number[]>();
  for (const { guideId, areaId, places } of check.items) {
    if (places <= 0 || !guideOrder.has(guideId)) continue;
    const ids = byArea.get(areaId) ?? [];
    if (!ids.includes(guideId)) ids.push(guideId);
    byArea.set(areaId, ids);
  }
  return data.areas
    .filter((area) => byArea.has(area.id))
    .map((area) => ({
      area,
      guideIds: byArea
        .get(area.id)!
        .sort((a, b) => guideOrder.get(a)! - guideOrder.get(b)!),
    }));
}

/**
 * The ready-made guides for the visitor's area: its own, else its county's
 * (a listed city without ready-made guides).
 */
export function readyMadeFor(
  ready: readonly ReadyMadeArea[],
  areas: readonly GuideArea[],
  areaId: string | null,
): ReadyMadeArea | null {
  if (!areaId) return null;
  const own = ready.find(({ area }) => area.id === areaId);
  if (own) return own;
  const countyId = areas.find(({ id }) => id === areaId)?.countyId;
  return (countyId && ready.find(({ area }) => area.id === countyId)) || null;
}
