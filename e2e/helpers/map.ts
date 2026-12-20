import { type Locator, type Page, expect } from '@playwright/test';

import {
  ASYNC_UI_TIMEOUT_MS,
  MAP_PINS_LOAD_TIMEOUT_MS,
  MAP_ZOOM_TO_CITY_TIMEOUT_MS,
  PRESENCE_PROBE_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
} from '../timeouts';
import { isV2SearchEnabled } from './live-config';

/**
 * The search map's container. Its circles are drawn on a canvas, so the map
 * writes what it shows into data attributes each time it settles (`idle`):
 * `data-zoom`, `data-shown-places` (circles in view) and `data-shown-counts`
 * (circles in view showing their number of resources).
 */
export function getSearchMap(page: Page) {
  return page.getByTestId('search-map');
}

/** Reads one of the map's numeric `data-*` attributes (0 until it first settles). */
export async function getSearchMapNumber(
  page: Page,
  attribute: 'data-zoom' | 'data-shown-places' | 'data-shown-counts',
) {
  return Number((await getSearchMap(page).getAttribute(attribute)) ?? 0);
}

/**
 * Opens the legend where it is folded behind its "Map legend" button (v2, and
 * v1 below `lg`; on a v1 desktop it is always open and the button is hidden),
 * then waits for its "Loading all locations…" row to go: all of the search's
 * pins have arrived within `MAP_PINS_LOAD_TIMEOUT_MS`.
 */
export async function waitForMapPinsLoaded(page: Page) {
  const legend = page.getByTestId('map-legend');
  await expect(legend).toBeAttached({ timeout: UI_SHELL_TIMEOUT_MS });
  const toggle = page.locator(
    `button[aria-controls="${await legend.getAttribute('id')}"]`,
  );
  if (
    !(await legend.isVisible()) &&
    (await toggle.getAttribute('aria-expanded')) !== 'true'
  ) {
    await toggle.click();
  }
  await expect(legend).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  await expect(page.getByTestId('map-legend-loading')).toBeHidden({
    timeout: MAP_PINS_LOAD_TIMEOUT_MS,
  });
}

/**
 * Circles of the list's current page that stand for several resources at one
 * address. Each list circle has an invisible DOM target over it, carrying its
 * number of resources in `data-resources`.
 */
export function getSharedListMapPoints(page: Page) {
  return getSearchMap(page).locator(
    '[data-testid="map-point"]:not([data-resources="1"])',
  );
}

/** Circles of the list's current page with a single resource at their address. */
export function getSingleListMapPoints(page: Page) {
  return getSearchMap(page).locator(
    '[data-testid="map-point"][data-resources="1"]',
  );
}

/**
 * The first of `points` whose target lies inside the map's box. A v2 map
 * frames only part of the results, so a circle outside the frame has a DOM
 * target off the map, where a wheel step would hit the page, not the map.
 */
export async function findPointInMapView(page: Page, points: Locator) {
  const map = getSearchMap(page);
  let found: Locator | undefined;
  await expect
    .poll(
      async () => {
        const mapBox = await map.boundingBox();
        if (!mapBox) return false;
        const total = await points.count();
        for (let i = 0; i < total; i += 1) {
          const candidate = points.nth(i);
          const box = await candidate.boundingBox();
          if (
            box &&
            box.x >= mapBox.x &&
            box.y >= mapBox.y &&
            box.x + box.width <= mapBox.x + mapBox.width &&
            box.y + box.height <= mapBox.y + mapBox.height
          ) {
            found = candidate;
            return true;
          }
        }
        return false;
      },
      {
        message: 'No matching circle lies inside the map box',
        timeout: UI_SHELL_TIMEOUT_MS,
      },
    )
    .toBe(true);
  return found!;
}

/** The centre of a list circle's target, which is the circle's centre on the canvas. */
async function getCenter(point: Locator) {
  const box = await point.boundingBox();
  if (!box) throw new Error('The map point has no box: is it in view?');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * City level, from where a shared address shows its count (`COUNTS_MIN_ZOOM`
 * in each map's points layer: `maplibre-v1` and `maplibre`).
 */
export const getCountsMinZoom = () => (isV2SearchEnabled() ? 8 : 10);

/**
 * One wheel step. MapLibre zooms at most one level per wheel event; a delta
 * this large gets close to that (300px is only about 0.4 of a level).
 */
const WHEEL_STEP_PX = 2000;

/**
 * Zooms the map in with the mouse wheel over `point` until it reaches
 * `minZoom`.
 *
 * A wheel step zooms in by at most one level and a whole state starts
 * around zoom 5, so it takes several steps. Each step waits only for the map
 * to settle at a higher zoom (a step the map drops is simply repeated).
 */
async function zoomInTo(page: Page, point: Locator, minZoom: number) {
  await expect(async () => {
    const zoom = await getSearchMapNumber(page, 'data-zoom');
    if (zoom >= minZoom) return;

    // Aimed again at every step: each level doubles a sub-pixel miss, which
    // would carry the point out of the map by street level.
    const { x, y } = await getCenter(point);
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -WHEEL_STEP_PX);
    await expect
      .poll(() => getSearchMapNumber(page, 'data-zoom'), {
        timeout: PRESENCE_PROBE_TIMEOUT_MS,
      })
      .toBeGreaterThan(zoom);
    expect(await getSearchMapNumber(page, 'data-zoom')).toBeGreaterThanOrEqual(
      minZoom,
    );
  }).toPass({ timeout: MAP_ZOOM_TO_CITY_TIMEOUT_MS });
}

/**
 * Zooms in over `point` to city level, then waits for some circle in view to
 * show its count.
 */
export async function zoomInUntilCountsShow(page: Page, point: Locator) {
  await zoomInTo(page, point, getCountsMinZoom());

  await expect
    .poll(() => getSearchMapNumber(page, 'data-shown-counts'), {
      timeout: ASYNC_UI_TIMEOUT_MS,
    })
    .toBeGreaterThan(0);
}

/**
 * Street level: circles of neighbouring addresses, which overlap at city
 * level in a dense town, are apart, so a click reaches the one it aims at.
 */
const STREET_ZOOM = 15;

/** Zooms in over `point` until no neighbouring circle covers it. */
export async function zoomInToStreet(page: Page, point: Locator) {
  await zoomInTo(page, point, STREET_ZOOM);
}

/**
 * Clicks a list circle on the canvas. Its DOM target lets the mouse through
 * (`pointer-events: none`), so the click is sent to its position.
 */
export async function clickMapPoint(page: Page, point: Locator) {
  const { x, y } = await getCenter(point);
  await page.mouse.click(x, y);
}

export type OutlineGeometry = { type: string; coordinates?: unknown };

export type OutlineLayer = {
  color: string;
  opacity: number | undefined;
  dash: number[] | undefined;
  geometry: OutlineGeometry;
};

export type SearchOutlines = {
  area: OutlineLayer | null;
  reach: OutlineLayer | null;
  view: [number, number, number, number];
};

/**
 * What the search map draws, read from its MapLibre layers: the outline
 * (`search-area`, a Region's outline or a radius circle) and the band past it
 * (`search-reach`), each with its line colour, opacity, dash and GeoJSON, plus
 * the view as [west, south, east, north]. The canvas has no DOM and the map
 * keeps no handle on `window`, so the map object is found in the React hooks
 * of the `search-map` element's component (the `mapLibreMap` ref). Throws a
 * named error when that lookup breaks.
 */
export async function readSearchOutlines(page: Page): Promise<SearchOutlines> {
  let outlines: SearchOutlines | null = null;
  await expect
    .poll(
      async () => {
        outlines = await readOutlinesNow(page);
        return outlines !== null;
      },
      {
        timeout: UI_SHELL_TIMEOUT_MS,
        message:
          'The map object is not reachable from the search-map element: update readSearchOutlines in e2e/helpers/map.ts',
      },
    )
    .toBe(true);
  return outlines!;
}

async function readOutlinesNow(page: Page): Promise<SearchOutlines | null> {
  return page.evaluate(() => {
    const element = document.querySelector<HTMLElement>(
      '[data-testid="search-map"]',
    );
    const fiberKey = element
      ? Object.keys(element).find((key) => key.startsWith('__reactFiber$'))
      : undefined;
    type FiberLike = {
      return: FiberLike | null;
      memoizedState: { memoizedState: unknown; next: unknown } | null;
    };
    let map: any = null;
    let fiber: FiberLike | null = fiberKey ? (element as any)[fiberKey] : null;
    for (; fiber && !map; fiber = fiber.return) {
      let hook: any = fiber.memoizedState;
      for (; hook && typeof hook === 'object' && !map; hook = hook.next) {
        const ref = hook.memoizedState;
        try {
          if (
            ref &&
            typeof ref === 'object' &&
            typeof ref.current?.getLayer === 'function' &&
            ref.current.getStyle()
          ) {
            map = ref.current;
          }
        } catch {
          continue;
        }
      }
    }
    if (!map) return null;

    const layerOf = (outlineId: string, sourceId: string) => {
      if (!map.getLayer(outlineId)) return null;
      return {
        color: map.getPaintProperty(outlineId, 'line-color') as string,
        opacity: map.getPaintProperty(outlineId, 'line-opacity') as
          number | undefined,
        dash: map.getPaintProperty(outlineId, 'line-dasharray') as
          number[] | undefined,
        geometry: map.getSource(sourceId).serialize().data.geometry,
      };
    };
    const bounds = map.getBounds();
    return {
      area: layerOf('search-area-outline', 'search-area'),
      reach: layerOf('search-reach-outline', 'search-reach'),
      view: [
        bounds.getWest(),
        bounds.getSouth(),
        bounds.getEast(),
        bounds.getNorth(),
      ] as [number, number, number, number],
    };
  });
}

export type LonLatBounds = {
  west: number;
  south: number;
  east: number;
  north: number;
};

/** The box around every [longitude, latitude] pair found in a GeoJSON value. */
export function boundsOfGeometry(geometry: unknown): LonLatBounds {
  const bounds = { west: 180, south: 90, east: -180, north: -90 };
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (!Array.isArray(node)) {
      Object.values(node).forEach(visit);
      return;
    }
    if (typeof node[0] === 'number' && typeof node[1] === 'number') {
      bounds.west = Math.min(bounds.west, node[0]);
      bounds.east = Math.max(bounds.east, node[0]);
      bounds.south = Math.min(bounds.south, node[1]);
      bounds.north = Math.max(bounds.north, node[1]);
      return;
    }
    node.forEach(visit);
  };
  visit(geometry);
  return bounds;
}

const EARTH_RADIUS_MILES = 3958.8;

/** Great-circle distance in miles. */
export function distanceInMiles(
  from: { longitude: number; latitude: number },
  to: { longitude: number; latitude: number },
) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(to.latitude - from.latitude);
  const dLon = radians(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(from.latitude)) *
      Math.cos(radians(to.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(a));
}

/** Smallest and largest distance in miles from `centre` to any vertex of the geometry. */
export function vertexDistancesInMiles(
  geometry: unknown,
  centre: { longitude: number; latitude: number },
) {
  const distances: number[] = [];
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (!Array.isArray(node)) {
      Object.values(node).forEach(visit);
      return;
    }
    if (typeof node[0] === 'number' && typeof node[1] === 'number') {
      distances.push(
        distanceInMiles(centre, { longitude: node[0], latitude: node[1] }),
      );
      return;
    }
    node.forEach(visit);
  };
  visit(geometry);
  return { min: Math.min(...distances), max: Math.max(...distances) };
}
