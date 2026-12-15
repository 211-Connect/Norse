import { type Locator, type Page } from '@playwright/test';

import { getMapPinsFixtureForCurrentTenant } from './fixtures/tenants';
import {
  clickMapPoint,
  expect,
  getSearchMap,
  getSearchMapNumber,
  getSharedListMapPoints,
  getSingleListMapPoints,
  goHome,
  performSearch,
  skipOnV2SearchTenants,
  test,
  waitForMapPinsLoaded,
  waitForSearchResultsSettled,
  zoomInUntilCountsShow,
} from './helpers';
import { ASYNC_UI_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

skipOnV2SearchTenants();

/**
 * Every result on the search map (`showAllResultsOnMap`, docs/map-pins.md):
 * an empty search shows the whole directory as circles, counts on shared
 * addresses appear only once zoomed in, and a click on a list circle opens
 * no popup.
 */
test.describe('Search map: every result', () => {
  const fixture = getMapPinsFixtureForCurrentTenant();

  test.skip(
    !fixture,
    'Show all results on the map is not on for this tenant/environment (no mapPins in e2e/fixtures/tenants.ts)',
  );

  test.beforeEach(async ({ page }) => {
    await goHome(page);
  });

  /** Steps 1-4, shared by both scenarios. */
  async function searchEverythingOnTheMap(page: Page) {
    await test.step('1-2. Empty search from the home page', async () => {
      await performSearch(page, {
        query: '',
        query_label: '',
        query_type: 'text',
      });
      await waitForSearchResultsSettled(page);
    });

    await test.step('3. Result total and legend; every pin loads', async () => {
      await expect(page.locator('#result-total')).toHaveText(
        fixture!.resultTotal,
        { timeout: UI_SHELL_TIMEOUT_MS },
      );
      await waitForMapPinsLoaded(page);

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
  }) => {
    await searchEverythingOnTheMap(page);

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
  }) => {
    await searchEverythingOnTheMap(page);

    const single = getSingleListMapPoints(page).first();
    await zoomInAround(
      page,
      single,
      'No address on the list page has a single resource',
    );

    await expectNoPopup(page, single);
  });
});
