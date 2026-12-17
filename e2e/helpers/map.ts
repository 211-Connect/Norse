import { type Locator, type Page, expect } from '@playwright/test';

import {
  ASYNC_UI_TIMEOUT_MS,
  MAP_PINS_LOAD_TIMEOUT_MS,
  MAP_ZOOM_TO_CITY_TIMEOUT_MS,
  PRESENCE_PROBE_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
} from '../timeouts';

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
 * Opens the legend (folded behind its "Map legend" button), then waits for
 * its "Loading all locations…" row to go: all of the search's pins have
 * arrived within `MAP_PINS_LOAD_TIMEOUT_MS`.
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
 * The first of `points` that lies inside the map. The map frames the
 * best-ranked results, so other list circles can be outside the view, where
 * neither the wheel nor a click reaches them.
 */
export async function getMapPointInView(page: Page, points: Locator) {
  let index = -1;
  await expect
    .poll(
      async () => {
        const map = await getSearchMap(page).boundingBox();
        const boxes = await Promise.all(
          (await points.all()).map((point) => point.boundingBox()),
        );
        index = boxes.findIndex((box) => {
          if (!map || !box) return false;
          const x = box.x + box.width / 2 - map.x;
          const y = box.y + box.height / 2 - map.y;
          return x >= 0 && y >= 0 && x <= map.width && y <= map.height;
        });
        return index;
      },
      {
        message: 'no such list circle in the map view',
        timeout: ASYNC_UI_TIMEOUT_MS,
      },
    )
    .toBeGreaterThanOrEqual(0);
  return points.nth(index);
}

/** The centre of a list circle's target, which is the circle's centre on the canvas. */
async function getCenter(point: Locator) {
  const box = await point.boundingBox();
  if (!box) throw new Error('The map point has no box: is it in view?');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * City level, from where a shared address shows its count (`COUNTS_MIN_ZOOM`
 * in the map's points layer).
 */
export const COUNTS_MIN_ZOOM = 8;

/**
 * One wheel step. MapLibre zooms at most one level per wheel event; a delta
 * this large gets close to that (300px is only about 0.4 of a level).
 */
const WHEEL_STEP_PX = 2000;

/**
 * Zooms the map in with the mouse wheel over `point`, which stays under the
 * cursor, until it reaches city level, then waits for some circle in view to
 * show its count.
 *
 * A wheel step zooms in by at most one level and a whole state starts
 * around zoom 5, so it takes several steps. Each step waits only for the map
 * to settle at a higher zoom (a step the map drops is simply repeated), not
 * for counts that can't show below city level.
 */
export async function zoomInUntilCountsShow(page: Page, point: Locator) {
  const { x, y } = await getCenter(point);
  await page.mouse.move(x, y);

  await expect(async () => {
    const zoom = await getSearchMapNumber(page, 'data-zoom');
    if (zoom >= COUNTS_MIN_ZOOM) return;

    await page.mouse.wheel(0, -WHEEL_STEP_PX);
    await expect
      .poll(() => getSearchMapNumber(page, 'data-zoom'), {
        timeout: PRESENCE_PROBE_TIMEOUT_MS,
      })
      .toBeGreaterThan(zoom);
    expect(await getSearchMapNumber(page, 'data-zoom')).toBeGreaterThanOrEqual(
      COUNTS_MIN_ZOOM,
    );
  }).toPass({ timeout: MAP_ZOOM_TO_CITY_TIMEOUT_MS });

  await expect
    .poll(() => getSearchMapNumber(page, 'data-shown-counts'), {
      timeout: ASYNC_UI_TIMEOUT_MS,
    })
    .toBeGreaterThan(0);
}

/**
 * Clicks a list circle on the canvas. Its DOM target lets the mouse through
 * (`pointer-events: none`), so the click is sent to its position.
 */
export async function clickMapPoint(page: Page, point: Locator) {
  const { x, y } = await getCenter(point);
  await page.mouse.click(x, y);
}
