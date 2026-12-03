import {
  type Coords,
  distanceBetweenCoordsInMiles,
} from '@/app/(app)/shared/lib/utils';
import type { ResultType } from '@/app/(app)/shared/store/results';

export const milesFrom = (
  from: readonly number[] | null | undefined,
  result: Pick<ResultType, 'location'>,
): number | undefined => {
  const point = result.location?.coordinates as Coords | undefined;
  if (!from || from.length !== 2 || !point) return undefined;
  return distanceBetweenCoordsInMiles(from as Coords, point);
};
