import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  expect,
  expectV2SearchShown,
  isLocationRequiredLive,
  isV2SearchEnabled,
  LOCALE,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

test.skip(!isV2SearchEnabled(), 'v2 search is off on this site');

async function openLocationStep(page: Page, query: string) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/find`, base);
  url.searchParams.set('query', query);
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await expectV2SearchShown(page);
  const step = page.locator('[data-step="location"]');
  await expect(step, 'location step on /find with no place').toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await expect(page.getByText('Not now', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Skip question')).toHaveCount(0);
  return step;
}

for (const width of [390, 1280]) {
  test.describe(`location question skip at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });
    test.setTimeout(120_000);

    test('one label, goes straight to results, location is not asked again', async ({
      page,
    }) => {
      test.skip(isLocationRequiredLive(), 'this site requires a location');
      const step = await openLocationStep(page, 'food and rent');
      const skip = page.getByTestId('guide-see-results');
      await expect(skip).toHaveText('Skip to results');
      await skip.click();
      await page.waitForURL(/\/search\?.*asked=location/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.locator('#search-results-heading')).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await waitForSearchResultsSettled(page);
      await expect(step).toHaveCount(0);
      await expect(page.getByTestId('results-place-step')).toHaveCount(0);
    });

    test('a site that requires a location offers no Skip to results', async ({
      page,
    }) => {
      test.skip(
        !isLocationRequiredLive(),
        'this site does not require a location',
      );
      await openLocationStep(page, 'food and rent');
      await expect(page.getByTestId('guide-see-results')).toHaveCount(0);
    });
  });
}
