import type { RefinementType } from '@/app/(app)/shared/lib/nav-from/nav-from';

import type { SearchIntent } from '../intent';

type DistanceIntent = Pick<SearchIntent, 'distance'>;

/** Miles, with `0` ("any distance") as the widest; undefined when not stated or not a number. */
function miles(intent: DistanceIntent): number | undefined {
  if (!intent.distance.stated) return undefined;
  const value = Number(intent.distance.value);
  if (!Number.isFinite(value) || value < 0) return undefined;
  return value === 0 ? Number.POSITIVE_INFINITY : value;
}

/**
 * The `x-refinement-type` of a change made on the results page (docs/nav-from.md): `widened_distance` when
 * the search radius grew (to a larger number of miles, or to "any"), otherwise `refine`.
 */
export function refinementTypeOf(
  before: DistanceIntent,
  after: DistanceIntent,
): RefinementType {
  const from = miles(before);
  const to = miles(after);
  if (from !== undefined && to !== undefined && to > from) {
    return 'widened_distance';
  }
  return 'refine';
}
