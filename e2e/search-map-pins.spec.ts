import { type Locator, type Page } from '@playwright/test';

import {
  clickMapPoint,
  expect,
  findPointInMapView,
  getCountsMinZoom,
  getSearchMap,
  getSearchMapNumber,
  getSharedListMapPoints,
  getSingleListMapPoints,
  isV2SearchEnabled,
  parseTrailingInteger,
  test,
  waitForMapPinsLoaded,
  waitForSearchResultsSettled,
  zoomInToStreet,
  zoomInUntilCountsShow,
} from './helpers';
import { ASYNC_UI_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/** `MAP_PINS_LIMIT` in src/app/(app)/features/search/utils/map-pins.ts. */
const MAP_PINS_LIMIT = 10_000;

/**
 * Every result on the search map (docs/map-pins.md), on every tenant:
 * an empty search shows the whole directory as circles, counts on shared
 * addresses appear only once zoomed in, and a click on a list circle opens
 * its popup on v1 and none on v2, which has its own map.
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
      if (zoom >= getCountsMinZoom()) return;
      if (isV2SearchEnabled()) {
        await expect
          .poll(
            () =>
              getSearchMap(page).evaluate((map) => {
                const places = Number(map.getAttribute('data-shown-places'));
                const counts = Number(map.getAttribute('data-shown-counts'));
                return counts > 0 && counts < places;
              }),
            {
              message:
                'v2 draws a count on every shared address at any zoom and none on a single resource: counts are above 0 and below places (PR #1473)',
              timeout: ASYNC_UI_TIMEOUT_MS,
            },
          )
          .toBe(true);
        return;
      }
      await expect(getSearchMap(page)).toHaveAttribute(
        'data-shown-counts',
        '0',
      );
    });
  }

  /**
   * Step 6: a click on a list circle opens its popup, linking to its
   * resources (v1), or opens none (v2).
   */
  async function expectClickResult(
    page: Page,
    point: Locator,
    popup: { testId: string; linkTestId: string },
  ) {
    await test.step('6. A click on a list circle', async () => {
      const resources = Number(await point.getAttribute('data-resources'));
      await zoomInToStreet(page, point);
      await clickMapPoint(page, point);

      if (!isV2SearchEnabled()) {
        const opened = getSearchMap(page).getByTestId(popup.testId);
        await expect(opened).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
        const links = opened.getByTestId(popup.linkTestId);
        await expect(links).toHaveCount(resources);
        await expect(links.first()).toHaveAttribute('href', /\/search\/.+/);
        return;
      }

      await expect(page.getByTestId('map-site-popup')).toHaveCount(0);
      await expect(page.getByTestId('map-popup')).toHaveCount(0);
      await expect(getSearchMap(page).getByRole('dialog')).toHaveCount(0);
    });
  }

  test('an empty search shows every result; clicking a shared address', async ({
    page,
    baseURL,
  }) => {
    await searchEverythingOnTheMap(page, baseURL!);

    const shared = getSharedListMapPoints(page).first();
    await expect(
      shared,
      'No address on the list page has several resources',
    ).toBeAttached({ timeout: UI_SHELL_TIMEOUT_MS });
    await test.step('5. Zooming in shows counts', () =>
      zoomInUntilCountsShow(page, shared));

    await expectClickResult(page, shared, {
      testId: 'map-site-popup',
      linkTestId: 'map-site-popup-resource',
    });
  });

  test('an empty search shows every result; clicking a single resource', async ({
    page,
    baseURL,
  }) => {
    await searchEverythingOnTheMap(page, baseURL!);

    // No counts step: a remote address may have no shared one near it.
    await expect(
      getSingleListMapPoints(page).first(),
      'No address on the list page has a single resource',
    ).toBeAttached({ timeout: UI_SHELL_TIMEOUT_MS });
    const single = await findPointInMapView(page, getSingleListMapPoints(page));

    await expectClickResult(page, single, {
      testId: 'map-popup',
      linkTestId: 'map-popup-resource',
    });
  });
});
