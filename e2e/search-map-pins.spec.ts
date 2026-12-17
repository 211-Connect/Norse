import { type Locator, type Page } from '@playwright/test';

import {
  clickMapPoint,
  COUNTS_MIN_ZOOM,
  expect,
  getSearchMap,
  getSearchMapNumber,
  getSharedListMapPoints,
  getSingleListMapPoints,
  parseTrailingInteger,
  test,
  waitForMapPinsLoaded,
  waitForSearchResultsSettled,
  zoomInUntilCountsShow,
} from './helpers';
import { ASYNC_UI_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/** `MAP_PINS_LIMIT` in src/app/(app)/features/search/utils/map-pins.ts. */
const MAP_PINS_LIMIT = 10_000;

/**
 * Every result on the search map (docs/map-pins.md), on every tenant:
 * an empty search shows the whole directory as circles, counts on shared
 * addresses appear only once zoomed in, and a click on a list circle opens
 * no popup.
 */
test.describe('Search map: every result', () => {
  /** Steps 1-4, shared by both scenarios. */
  async function searchEverythingOnTheMap(page: Page, baseURL: string) {
    await test.step('1-2. Empty search', async () => {
      // Opened by URL: v2 tenants' search dialog has no submit for an empty
      // query, and the dialog is covered by the search specs.
      const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
      const url = new URL('en/search', base);
      url.searchParams.set('query', '');
      url.searchParams.set('query_label', '');
      url.searchParams.set('query_type', 'text');
      await page.goto(url.href);
      await waitForSearchResultsSettled(page);
    });

    await test.step('3. Result total and legend; every pin loads', async () => {
      await waitForMapPinsLoaded(page);

      // `1-25 of 4,312`, or `1-25 of 10,000+` past the cap: the list stops
      // where the pins do (MAP_PINS_LIMIT). The v2 page shows no total for
      // an empty search.
      const resultTotal = page.locator('#result-total');
      if ((await resultTotal.count()) > 0) {
        await expect(resultTotal).toHaveText(/^1-\d+ of \d[\d.,\s]*\+?$/, {
          timeout: UI_SHELL_TIMEOUT_MS,
        });
        const text = ((await resultTotal.textContent()) ?? '').trim();
        const total = parseTrailingInteger(text);
        expect(total).toBeGreaterThan(0);
        expect(total).toBeLessThanOrEqual(MAP_PINS_LIMIT);
        if (text.endsWith('+')) expect(total).toBe(MAP_PINS_LIMIT);
      }

      // The map draws more places than the list's page holds: the rest of
      // the search, not only the page.
      const listed = await page.getByTestId('resource-link').count();
      await expect
        .poll(() => getSearchMapNumber(page, 'data-shown-places'), {
          timeout: ASYNC_UI_TIMEOUT_MS,
        })
        .toBeGreaterThan(listed);
    });

    await test.step('4. No counts on the whole-directory view', async () => {
      // A one-county directory (SCC) fits at city level, where counts belong.
      const zoom = await getSearchMapNumber(page, 'data-zoom');
      if (zoom >= COUNTS_MIN_ZOOM) return;
      await expect(getSearchMap(page)).toHaveAttribute(
        'data-shown-counts',
        '0',
      );
    });
  }

  /** Step 5: zooms in around `point` until counts show. */
  async function zoomInAround(page: Page, point: Locator, missing: string) {
    await test.step('5. Zooming in shows counts', async () => {
      await expect(point, missing).toBeAttached({
        timeout: UI_SHELL_TIMEOUT_MS,
      });
      await zoomInUntilCountsShow(page, point);
    });
  }

  /** Step 6: a click on a list circle opens no popup. */
  async function expectNoPopup(page: Page, point: Locator) {
    await test.step('6. A click on a list circle opens no popup', async () => {
      await clickMapPoint(page, point);
      await expect(page.getByTestId('map-site-popup')).toHaveCount(0);
      await expect(page.getByTestId('map-popup')).toHaveCount(0);
      await expect(getSearchMap(page).getByRole('dialog')).toHaveCount(0);
    });
  }

  test('an empty search shows every result; a shared address opens no popup', async ({
    page,
    baseURL,
  }) => {
    await searchEverythingOnTheMap(page, baseURL!);

    const shared = getSharedListMapPoints(page).first();
    await zoomInAround(
      page,
      shared,
      'No address on the list page has several resources',
    );

    await expectNoPopup(page, shared);
  });

  test('an empty search shows every result; a single resource opens no popup', async ({
    page,
    baseURL,
  }) => {
    await searchEverythingOnTheMap(page, baseURL!);

    const single = getSingleListMapPoints(page).first();
    await zoomInAround(
      page,
      single,
      'No address on the list page has a single resource',
    );

    await expectNoPopup(page, single);
  });
});
