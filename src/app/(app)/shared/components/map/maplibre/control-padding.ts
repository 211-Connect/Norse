import type { PaddingOptions } from 'maplibre-gl';
import { createContext, type RefObject } from 'react';

export const MapControlsAreaContext =
  createContext<RefObject<HTMLElement | null> | null>(null);

export const MAP_CONTROL_ATTRIBUTE = 'data-map-control';

const BASE_PADDING = 40;
const CLEARANCE = 12;
const MAX_SHARE_PER_AXIS = 0.8;
const CLEAR_BORDER_SHARE = 0.09;
const CONTROL_SELECTOR = `[${MAP_CONTROL_ATTRIBUTE}], .maplibregl-ctrl-attrib`;

type Box = Pick<DOMRect, 'top' | 'bottom' | 'left' | 'right'>;

export function paddingForControls(
  map: Box & { width?: number; height?: number },
  controls: readonly Box[],
  base = BASE_PADDING,
): PaddingOptions {
  const height = map.bottom - map.top;
  const width = map.right - map.left;
  const padding = { top: base, bottom: base, left: base, right: base };
  const clearances = (box: Box) => {
    const isUpper = (box.top + box.bottom) / 2 - map.top < height / 2;
    const isLeftward = (box.left + box.right) / 2 - map.left < width / 2;
    return {
      vertical: {
        side: isUpper ? ('top' as const) : ('bottom' as const),
        size:
          (isUpper ? box.bottom - map.top : map.bottom - box.top) + CLEARANCE,
      },
      horizontal: {
        side: isLeftward ? ('left' as const) : ('right' as const),
        size:
          (isLeftward ? box.right - map.left : map.right - box.left) +
          CLEARANCE,
      },
    };
  };
  for (const box of controls) {
    if (box.right - box.left <= 0 || box.bottom - box.top <= 0) continue;
    const { vertical, horizontal } = clearances(box);
    const { side, size } =
      vertical.size / height <= horizontal.size / width ? vertical : horizontal;
    padding[side] = Math.max(padding[side], size);
  }
  const room = (size: number, a: number, b: number) =>
    a + b <= size * MAX_SHARE_PER_AXIS ? [a, b] : [base, base];
  [padding.top, padding.bottom] = room(height, padding.top, padding.bottom);
  [padding.left, padding.right] = room(width, padding.left, padding.right);
  return padding;
}

export function withClearBorder(
  overlays: PaddingOptions,
  { width, height }: { width: number; height: number },
): PaddingOptions {
  const { top = 0, bottom = 0, left = 0, right = 0 } = overlays;
  const down = Math.max(0, height - top - bottom) * CLEAR_BORDER_SHARE;
  const across = Math.max(0, width - left - right) * CLEAR_BORDER_SHARE;
  return {
    top: top + down,
    bottom: bottom + down,
    left: left + across,
    right: right + across,
  };
}

export function measureControlPadding(
  mapElement: HTMLElement | null,
  base = BASE_PADDING,
  controlsArea?: HTMLElement | null,
): PaddingOptions {
  if (!mapElement) {
    return {
      top: BASE_PADDING,
      bottom: BASE_PADDING,
      left: BASE_PADDING,
      right: BASE_PADDING,
    };
  }
  const scope =
    controlsArea ?? mapElement.parentElement?.parentElement ?? mapElement;
  const boxes = [...scope.querySelectorAll(CONTROL_SELECTOR)].map((element) =>
    element.getBoundingClientRect(),
  );
  return paddingForControls(mapElement.getBoundingClientRect(), boxes, base);
}

export function isInsidePadding(
  point: { x: number; y: number },
  size: { width: number; height: number },
  padding: PaddingOptions,
): boolean {
  const { top = 0, bottom = 0, left = 0, right = 0 } = padding;
  return (
    point.x >= left &&
    point.x <= size.width - right &&
    point.y >= top &&
    point.y <= size.height - bottom
  );
}
