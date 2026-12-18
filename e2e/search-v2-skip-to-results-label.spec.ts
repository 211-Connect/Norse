import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { expect, isLocationRequiredLive, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** Skips for tenants without v2 search or without the location step. */

const LOCATION_HEADING = 'Where should we look?';

async function openFind(page: Page, query: string) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/find`, base);
  url.searchParams.set('query', query);
  await page.goto(url.href, { waitUntil: 'networkidle' });
}

for (const width of [390, 1280]) {
  test.describe(`location question skip at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });
    test.setTimeout(120_000);

    test('one label, goes straight to results, location is not asked again', async ({
      page,
    }) => {
      await openFind(page, 'food and rent');
      const location = page.getByRole('heading', { name: LOCATION_HEADING });
      test.skip(!(await location.isVisible()), 'no location step');
      await expect(page.getByText('Not now', { exact: true })).toHaveCount(0);
      await expect(page.getByText('Skip question')).toHaveCount(0);
      const skip = page.getByTestId('guide-see-results');
      if (isLocationRequiredLive()) {
        await expect(skip).toHaveCount(0);
        return;
      }
      await expect(skip).toHaveText('Skip to results');
      await skip.click();
      await page.waitForURL(/\/search\?.*asked=location/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.locator('#search-results-heading')).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(1500);
      await expect(
        page.getByRole('heading', { name: LOCATION_HEADING }),
      ).toHaveCount(0);
    });
  });
}
