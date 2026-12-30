import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  closeFilters,
  expect,
  getFilterContainer,
  goHome,
  isV2SearchEnabled,
  LOCALE,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * A person who opened the filter sheet on the v2 results page presses Back to
 * leave the sheet, and wants to stay on the results with what was picked in it.
 * The next Back works as usual.
 */

const tenant = getCurrentTenant();

function resultsUrl(): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const query = new URLSearchParams({
    query: tenant.broadQuery,
    query_type: 'text',
    needs: 'N-FOD-01',
    location: 'Seattle, Washington',
    coords: '-122.3321,47.6062',
  });
  return new URL(`${LOCALE}/search?${query}`, base).href;
}

async function openResultsAfterHome(page: Page) {
  await goHome(page);
  const home = page.url();
  await page.goto(resultsUrl(), { waitUntil: 'domcontentloaded' });
  await waitForSearchResultsSettled(page);
  return { home, results: page.url() };
}

async function openSheet(page: Page) {
  const sheet = getFilterContainer(page);
  await expect(async () => {
    if (!(await sheet.isVisible())) {
      await page.getByTestId('toolbar-filter').click({ timeout: 2000 });
    }
    await expect(sheet).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
  return sheet;
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 900 },
]) {
  test.describe(`The filter sheet and the browser's Back at ${viewport.width}px`, () => {
    test.use({ viewport });
    test.skip(() => !isV2SearchEnabled(), 'tenant has no v2 search');

    test('Back closes the filters and keeps the page; the next Back leaves', async ({
      page,
    }) => {
      const { home, results } = await openResultsAfterHome(page);
      const sheet = await openSheet(page);
      await page.goBack();
      await expect(sheet).toBeHidden({ timeout: UI_SHELL_TIMEOUT_MS });
      expect(page.url()).toBe(results);
      await page.goBack();
      await expect(page).toHaveURL(home, { timeout: SEARCH_NAV_TIMEOUT_MS });
    });

    test('closing the filters leaves no extra Back step', async ({ page }) => {
      const { home } = await openResultsAfterHome(page);
      const sheet = await openSheet(page);
      await closeFilters(page);
      await expect(sheet).toBeHidden({ timeout: UI_SHELL_TIMEOUT_MS });
      await page.goBack();
      await expect(page).toHaveURL(home, { timeout: SEARCH_NAV_TIMEOUT_MS });
    });

    // A person who picks in the sheet on a slow line sees that the results are loading.
    test('the loading bar runs while a pick from the sheet loads', async ({
      page,
    }) => {
      test.skip(viewport.width >= 768, 'the sheet has Sort below 768px only');
      await openResultsAfterHome(page);
      const sheet = await openSheet(page);
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(
        (url) => url.searchParams.has('sort'),
        async (route) => {
          await held;
          await route.continue();
        },
      );
      await sheet.getByRole('combobox', { name: /sort by/i }).click();
      await page.getByRole('option', { name: /nearest/i }).click();
      await page.waitForTimeout(1500);
      await expect(page.locator('#nprogress')).toBeAttached();
      release();
    });

    for (const leave of ['Back', 'its close key'] as const) {
      test(`a picked sort stays when the sheet closes with ${leave}`, async ({
        page,
      }) => {
        test.skip(viewport.width >= 768, 'the sheet has Sort below 768px only');
        const { results } = await openResultsAfterHome(page);
        const sheet = await openSheet(page);
        await sheet.getByRole('combobox', { name: /sort by/i }).click();
        await page.getByRole('option', { name: /nearest/i }).click();
        await expect(page.getByRole('listbox')).toBeHidden();
        if (leave === 'Back') {
          await expect(page).not.toHaveURL(results, {
            timeout: SEARCH_NAV_TIMEOUT_MS,
          });
          await waitForSearchResultsSettled(page);
          await page.goBack();
        } else {
          await page.keyboard.press('Escape');
        }
        await expect(sheet).toBeHidden({ timeout: UI_SHELL_TIMEOUT_MS });
        await expect(page).not.toHaveURL(results, {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
        const filtered = page.url();
        await waitForSearchResultsSettled(page);
        expect(page.url()).toBe(filtered);
        await page.goBack();
        await expect(page).toHaveURL(results, {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
      });
    }
  });
}
