import {
  type Coords,
  distanceBetweenCoordsInMiles,
} from '@/app/(app)/shared/lib/utils';
import type { ResultType } from '@/app/(app)/shared/store/results';

export const milesFrom = (
  from: readonly number[] | null | undefined,
  result: Pick<ResultType, 'location' | 'distanceMiles'>,
): number | undefined => {
  if (result.distanceMiles !== undefined) {
    return result.distanceMiles > 0 ? result.distanceMiles : undefined;
  }
  const point = result.location?.coordinates as Coords | undefined;
  if (!from || from.length !== 2 || !point) return undefined;
  return distanceBetweenCoordsInMiles(from as Coords, point);
};

export const searchPointOf = (
  coords: string | null | undefined,
): [number, number] | null => {
  const parts = (coords ?? '').split(',');
  if (parts.length !== 2 || parts.some((part) => part.trim() === '')) {
    return null;
  }
  const [lng, lat] = parts.map(Number);
  return Number.isFinite(lng) && Number.isFinite(lat) ? [lng, lat] : null;
};

export const isSamePlace = (
  address: string | null | undefined,
  followers: readonly { address?: string | null }[],
): boolean =>
  Boolean(address) &&
  followers.every((follower) => follower.address === address);

export const roundedMilesText = (text: string | undefined) =>
  text?.replace(/\d+(\.\d+)?/, (miles) =>
    Number(miles) < 1 ? miles : String(Math.round(Number(miles))),
  );
