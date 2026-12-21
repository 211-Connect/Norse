import type { RefinementType } from '@/app/(app)/shared/lib/nav-from/nav-from';
import { isEverywhereLocation } from '@/app/(app)/shared/lib/search-utils';
import { areaDistance, isRegionId } from '@/types/areaSearch';

import type { SearchIntent, Slot } from '../intent';

type ReachIntent = Pick<SearchIntent, 'distance' | 'region' | 'location'>;

const valueOf = <T>(slot: Slot<T>): T | undefined =>
  slot.stated ? slot.value : undefined;

/**
 * The area searched (docs/area-search.md), or undefined for a point search. Read like `applyWriterRules`:
 * a valid region id with a location that isn't "Everywhere".
 */
function areaOf(intent: ReachIntent): string | undefined {
  const location = valueOf(intent.location)?.trim();
  if (!location || isEverywhereLocation(location)) return undefined;
  const region = valueOf(intent.region)?.trim();
  return isRegionId(region) ? region : undefined;
}

/**
 * How far the search reaches, larger is wider; undefined when it can't be compared.
 * A point search: its radius in miles, with `0` ("any distance") as the widest; undefined when not stated
 * or not a number. An area search: the miles past the area's outline, with "Area only" (no distance, or
 * `0`) as `0`, since a radius only adds to the area.
 */
function reach(intent: ReachIntent): number | undefined {
  if (areaOf(intent) !== undefined) {
    return areaDistance(valueOf(intent.distance)) ?? 0;
  }
  if (!intent.distance.stated) return undefined;
  const value = Number(intent.distance.value);
  if (!Number.isFinite(value) || value < 0) return undefined;
  return value === 0 ? Number.POSITIVE_INFINITY : value;
}

/**
 * The `x-refinement-type` of a change made on the results page (docs/nav-from.md): `widened_distance` when
 * the same place is searched further out (a larger radius, "any distance", or a radius past an area that
 * had "Area only" or a smaller one), otherwise `refine`. A change of area, or between an area and a point,
 * is a different place and so `refine`.
 */
export function refinementTypeOf(
  before: ReachIntent,
  after: ReachIntent,
): RefinementType {
  if (areaOf(before) !== areaOf(after)) return 'refine';
  const from = reach(before);
  const to = reach(after);
  if (from !== undefined && to !== undefined && to > from) {
    return 'widened_distance';
  }
  return 'refine';
}
