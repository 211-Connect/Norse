import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * v2 results toolbar. At 390 one Sort and filter button, without Print or
 * Share in the bar. At 1280 Sort, Filter, Print and Share are
 * separate controls. Skips for tenants without v2.
 */

const tenant = getCurrentTenant();

async function openResults(page: Page) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const query = new URLSearchParams({
    query: tenant.broadQuery,
    needs: 'N-FOD-01',
    location: 'Seattle, Washington',
    coords: '-122.3321,47.6062',
  });
  await page.goto(new URL(`${LOCALE}/search?${query}`, base).href, {
    waitUntil: 'domcontentloaded',
  });
  test.skip(
    !(await page
      .getByTestId('results-bar')
      .waitFor({ timeout: SEARCH_NAV_TIMEOUT_MS })
      .then(() => true)
      .catch(() => false)),
    'tenant has no v2 search',
  );
}

const toolbar = (page: Page) => page.locator('#search-container');
const sortButton = (page: Page) =>
  toolbar(page).getByRole('combobox', { name: /sort by/i });
const filterButton = (page: Page) => page.getByTestId('toolbar-filter');
const printButton = (page: Page) => page.getByTestId('print-directory-btn');
const shareButton = (page: Page) =>
  page.getByTestId('results-bar').getByRole('button', { name: /^share/i });

test.describe('v2 results toolbar at 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  // A phone user wants one Sort and filter button, so the bar stays small.
  test('one Sort and filter button, no Sort box, Print or Share in the bar', async ({
    page,
  }) => {
    await openResults(page);
    await expect(filterButton(page)).toContainText('Sort and filter');
    await expect(
      toolbar(page).getByRole('combobox', { name: /matches/i }),
    ).toBeVisible();
    await expect(sortButton(page)).toHaveCount(0);
    await expect(printButton(page)).toBeHidden();
    await expect(shareButton(page)).toBeHidden();
    await filterButton(page).click();
    await expect(
      page.getByRole('dialog').getByRole('combobox', { name: /sort by/i }),
    ).toBeVisible();
  });

  // A person tapping with a thumb wants the button to take a tap a little off its middle.
  test('the Sort and filter button takes a tap 22 px above and below its middle', async ({
    page,
  }) => {
    await openResults(page);
    await filterButton(page).scrollIntoViewIfNeeded();
    const box = (await filterButton(page).boundingBox())!;
    const misses = await filterButton(page).evaluate(
      (button, { x, y }) =>
        [-21.5, 21.5].filter(
          (offset) =>
            !button.contains(document.elementFromPoint(x, y + offset)),
        ),
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    );
    expect(misses, 'the button has a 44 px tap area').toEqual([]);
  });

  test('Filter opens the filter panel', async ({ page }) => {
    await openResults(page);
    await filterButton(page).click();
    await expect(page.locator('#filter-panel')).toBeVisible();
  });
});

test.describe('v2 results toolbar at 1280px', () => {
  test.use({ viewport: { width: 1280, height: 844 } });

  // A computer user wants Sort, Filter, Print and Share one click away each.
  test('Sort, Filter, Print and Share are separate controls', async ({
    page,
  }) => {
    await openResults(page);
    await expect(
      page
        .getByRole('combobox', { name: /sort by/i })
        .filter({ visible: true }),
    ).toBeVisible();
    await expect(filterButton(page)).toBeVisible();
    await expect(printButton(page)).toBeVisible();
    await expect(shareButton(page)).toBeVisible();
  });
});
