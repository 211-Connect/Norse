import { type Locator, type Page, expect } from '@playwright/test';

import {
  ASYNC_UI_TIMEOUT_MS,
  MAP_PINS_LOAD_TIMEOUT_MS,
  MAP_ZOOM_TO_CITY_TIMEOUT_MS,
  KEYBOARD_UI_STABILITY_MS,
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

/** `[west, south, east, north]` of what the map shows. */
export async function getSearchMapBounds(page: Page) {
  const value = await getSearchMap(page).getAttribute('data-map-bounds');
  const bounds = (value ?? '').split(',').map(Number);
  if (bounds.length !== 4 || bounds.some(Number.isNaN)) {
    throw new Error(`The map has no usable data-map-bounds: "${value}"`);
  }
  return bounds;
}

export async function isPlaceInMapView(page: Page, [lng, lat]: number[]) {
  const [west, south, east, north] = await getSearchMapBounds(page);
  return lng > west && lng < east && lat > south && lat < north;
}

export async function getSearchMapView(page: Page) {
  const map = getSearchMap(page);
  const center = await map.getAttribute('data-map-center');
  const zoom = await map.getAttribute('data-map-zoom');
  const parts = [...(center ?? '').split(','), zoom ?? ''];
  if (
    !center ||
    !zoom ||
    parts.length !== 3 ||
    parts.some((part) => part.trim() === '' || Number.isNaN(Number(part)))
  ) {
    throw new Error(
      `The map has no usable center or zoom: center "${center}", zoom "${zoom}"`,
    );
  }
  return parts.map((part) => Number(part).toFixed(6)).join(' ');
}

const VIEW_READ_INTERVAL_MS = 500;

/** Waits until two reads of the map's view, one interval apart, agree; returns that view. */
export async function restingView(page: Page) {
  let last = '';
  await expect(async () => {
    const previous = last;
    last = await getSearchMapView(page);
    expect(last).toBe(previous);
  }).toPass({
    intervals: [VIEW_READ_INTERVAL_MS],
    timeout: ASYNC_UI_TIMEOUT_MS,
  });
  return last;
}

/** Waits until the map has loaded, framed its view and attached the pins' click handlers. */
export async function waitForMapReady(page: Page) {
  await expect(
    getSearchMap(page),
    'the map is ready for pin clicks',
  ).toHaveAttribute('data-map-ready', 'true', {
    timeout: ASYNC_UI_TIMEOUT_MS,
  });
}

/** On a phone, switches the results to the Map tab; on a wide screen, does nothing. */
export async function showMapTab(page: Page) {
  if (page.viewportSize()!.width >= 768) return;
  const toggle = page.getByTestId('results-view-toggle');
  await expect(toggle).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  await expect(async () => {
    const button = toggle.getByRole('button', { name: 'Map' });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true', {
      timeout: KEYBOARD_UI_STABILITY_MS,
    });
  }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
}

/** Drags the map by the given distance, from its middle. */
export async function dragSearchMap(page: Page, dx: number, dy: number) {
  const box = await getSearchMap(page).boundingBox();
  if (!box) throw new Error('The map has no box');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 10 });
  await page.mouse.up();
}

/** A spot of bare map: on the canvas and well away from every result circle. */
export async function findBareMapSpot(page: Page) {
  const spot = await getSearchMap(page).evaluate((map) => {
    const box = map.getBoundingClientRect();
    const points = [...map.querySelectorAll('[data-testid="map-point"]')].map(
      (point) => point.getBoundingClientRect(),
    );
    for (let row = 0.8; row > 0.2; row -= 0.1) {
      for (let column = 0.2; column < 0.8; column += 0.1) {
        const x = box.x + box.width * column;
        const y = box.y + box.height * row;
        const isFree = points.every(
          (point) => Math.hypot(point.x - x, point.y - y) > 60,
        );
        if (isFree && document.elementFromPoint(x, y)?.tagName === 'CANVAS') {
          return { x, y };
        }
      }
    }
    return null;
  });
  if (!spot) throw new Error('No bare spot on the map');
  return spot;
}
