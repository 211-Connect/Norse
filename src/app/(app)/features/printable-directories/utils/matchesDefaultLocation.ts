import { PrintableDirectoryDefaultQueryConfigDto } from '@/lib/api/generated/data-contracts';
import { areaDistance } from '@/types/areaSearch';

import { getLocationConflict } from './getLocationConflict';

/**
 * Whether a query's location params are just the directory's default
 * location — e.g. filled in by `withDefaultQueryParams()` for "Go to search
 * results". Saving them would pin the source to that place, so it would no
 * longer follow later changes to the directory's default location.
 */
export function matchesDefaultLocation(
  defaultQueryConfig:
    PrintableDirectoryDefaultQueryConfigDto | null | undefined,
  queryParams: Record<string, unknown>,
): boolean {
  const { regionId, coords, radius } = defaultQueryConfig ?? {};
  const hasDefaultRadius = (miles: number | null | undefined) =>
    queryParams.distance == null ||
    miles == null ||
    Number(queryParams.distance) === miles;

  if (regionId && queryParams.region) {
    return (
      regionId === queryParams.region &&
      hasDefaultRadius(radius == null ? radius : areaDistance(radius))
    );
  }

  if (!coords || !queryParams.coords) {
    return false;
  }

  return (
    !getLocationConflict(defaultQueryConfig, queryParams) &&
    hasDefaultRadius(radius)
  );
}
