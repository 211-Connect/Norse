export type ListPlacement = 'auto' | 'below';

export function listMiddlewareNames(placement: ListPlacement): string[] {
  return placement === 'below'
    ? ['offset', 'shift', 'size']
    : ['offset', 'flip', 'shift', 'size'];
}

export const MIN_LIST_SPACE_PX = 160;

export const LIST_MAX_HEIGHT_PX = 352;
export const LIST_MIN_HEIGHT_PX = 120;
export const LIST_BOTTOM_RESERVE_PX = 96;
export const LIST_EDGE_RESERVE_PX = 16;

export function belowListMaxHeight(
  bottomLimit: number,
  inputBottom: number,
  reserve = LIST_BOTTOM_RESERVE_PX,
  maxHeight = LIST_MAX_HEIGHT_PX,
): number {
  const room = bottomLimit - inputBottom - reserve;
  return Math.round(Math.min(maxHeight, Math.max(LIST_MIN_HEIGHT_PX, room)));
}
