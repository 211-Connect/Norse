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

async function getPointInsideMap(page: Page, points: Locator) {
  const mapBox = await getSearchMap(page).boundingBox();
  if (!mapBox) return undefined;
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
      return candidate;
    }
  }
  return undefined;
}

/** One level out with the map's own minus key, which needs no pointer position. */
async function zoomMapOut(page: Page) {
  const zoom = await getSearchMapNumber(page, 'data-zoom');
  await getSearchMap(page).locator('canvas').first().press('-');
  await expect
    .poll(() => getSearchMapNumber(page, 'data-zoom'), {
      timeout: PRESENCE_PROBE_TIMEOUT_MS,
    })
    .toBeLessThan(zoom);
}

/**
 * The first of `points` whose target lies inside the map's box. A v2 map
 * frames only part of the results, so a circle outside the frame has a DOM
 * target off the map, where a wheel step would hit the page, not the map.
 * Where every one of them lies outside, the map zooms out until one is in.
 */
export async function findPointInMapView(page: Page, points: Locator) {
  let found: Locator | undefined;
  await expect(async () => {
    found = await getPointInsideMap(page, points);
    if (found) return;
    await zoomMapOut(page);
    found = await getPointInsideMap(page, points);
    expect(found, 'No matching circle lies inside the map box').toBeDefined();
  }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
  return found!;
}

/**
 * A hover card opens under a resting pointer and takes the wheel, so the map
 * would not zoom under it. Leaving the map closes it.
 */
async function closeHoverCard(page: Page) {
  await page.mouse.move(0, 0);
  await expect(getSearchMap(page).locator('.maplibregl-popup')).toHaveCount(0, {
    timeout: PRESENCE_PROBE_TIMEOUT_MS,
  });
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
    await closeHoverCard(page);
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
  }).toPass({ timeout: MAP_ZOOM_TO_CITY_TIMEOUT_MS, intervals: [100] });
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
