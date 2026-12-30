import type { RefinementType } from '@/app/(app)/shared/lib/nav-from/nav-from';
import { isEverywhereLocation } from '@/app/(app)/shared/lib/search-utils';
import { areaDistance, isRegionId } from '@/types/areaSearch';

import type { SearchIntent, Slot } from '../intent';

type ReachIntent = Pick<SearchIntent, 'distance' | 'region' | 'location'>;
type ResultsIntent = ReachIntent & Pick<SearchIntent, 'filters' | 'age'>;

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

/** The place searched: the area, or the location of a point search; undefined for "Everywhere" or none. */
function placeOf(intent: ReachIntent): string | undefined {
  const area = areaOf(intent);
  if (area !== undefined) return `area:${area}`;
  const location = valueOf(intent.location)?.trim();
  return location && !isEverywhereLocation(location)
    ? `point:${location}`
    : undefined;
}

/**
 * How far the search reaches, larger is wider; undefined when it can't be compared.
 * A point search: its radius in miles, with `0` ("any distance") as the widest. Not stated is `0`, as in
 * the request (`toSearchParams`); undefined when not a number. An area search: the miles past the area's outline, with "Area only" (no distance, or
 * `0`) as `0`, since a radius only adds to the area.
 */
function reach(intent: ReachIntent): number | undefined {
  if (areaOf(intent) !== undefined) {
    return areaDistance(valueOf(intent.distance)) ?? 0;
  }
  const value = Number(valueOf(intent.distance)?.trim() || 0);
  if (!Number.isFinite(value) || value < 0) return undefined;
  return value === 0 ? Number.POSITIVE_INFINITY : value;
}

/** The filters as one comparable string: a key without values is no filter, and order doesn't matter. */
function filtersKey(intent: ResultsIntent): string {
  return JSON.stringify(
    Object.entries(valueOf(intent.filters) ?? {})
      .map(([key, given]) => [key, [given].flat().map(String).sort()] as const)
      .filter(([, values]) => values.length > 0)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
}

/**
 * The `x-refinement-type` of a change made on the results page (docs/nav-from.md): what changed, or
 * `refine` when nothing or several things did.
 *
 * Distance: `widened_distance` when the same place is searched further out (a larger radius, "any
 * distance", or a radius past an area that had "Area only" or a smaller one), `narrowed_distance` when
 * less far. Another area or point, or a change between the two, is `area_changed` whatever its distance:
 * the reach of two places can't be compared.
 *
 * The sort is not here: `SortSelect` changes it alone and marks `sort_changed` itself.
 */
export function refinementTypeOf(
  before: ResultsIntent,
  after: ResultsIntent,
): RefinementType {
  const changes: RefinementType[] = [];
  if (filtersKey(before) !== filtersKey(after)) changes.push('filter_changed');
  // Age 0 is no age, as in the request (`toFindResourcesQuery`).
  if ((valueOf(before.age) || 0) !== (valueOf(after.age) || 0)) {
    changes.push('age_changed');
  }
  if (placeOf(before) !== placeOf(after)) {
    changes.push('area_changed');
  } else {
    const from = reach(before);
    const to = reach(after);
    if (from !== undefined && to !== undefined && from !== to) {
      changes.push(to > from ? 'widened_distance' : 'narrowed_distance');
    }
  }
  return changes.length === 1 ? changes[0] : 'refine';
}
