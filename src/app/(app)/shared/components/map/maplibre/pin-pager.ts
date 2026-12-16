import type { MarkerDef } from '../map-shared';

export const pagerCardIds = (
  point: Pick<MarkerDef, 'id' | 'memberIds'>,
): string[] | null => {
  const ids = [...new Set(point.memberIds ?? [])];
  return ids.length > 1 ? ids : null;
};

export const stepPager = (index: number, count: number, delta: 1 | -1) =>
  (index + delta + count) % count;

export const pagerLabel = (index: number, count: number) =>
  `Service ${index + 1} of ${count} at this address`;
