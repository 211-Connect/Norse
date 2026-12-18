import { baseURL } from '../playwright.config';
import {
  expect,
  getSearchMap,
  getSearchMapNumber,
  LOCALE,
  test,
  waitForMapPinsLoaded,
  waitForSearchResultsSettled,
  isV2SearchEnabled,
} from './helpers';
import { ASYNC_UI_TIMEOUT_MS } from './timeouts';

test.skip(!isV2SearchEnabled(), 'This site runs v1 search');

/**
 * Lucas's walk path: 'homeless' near Seattle, then the Housing question with
 * 'A Place to Sleep Tonight' picked. Services that share an address must show
 * their count on the map, not a plain circle.
 */

const QUESTION_SETTLE_MS = 3000;

const PHONE_MAX_WIDTH = 640;

const VIEWPORTS = [
  { name: '1280', width: 1280, height: 900 },
  { name: '390', width: 390, height: 844 },
];

function searchUrl(): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', 'homeless');
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  url.searchParams.set('region', 'place:5363000');
  return url.href;
}

for (const viewport of VIEWPORTS) {
  test.describe(`shared-address pins on the walk path at ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('a shared address shows its count', async ({ page }) => {
      await page.goto(searchUrl());
      await waitForSearchResultsSettled(page);
      const sleepTonight = page.getByText('A Place to Sleep Tonight').first();
      const header = page.getByRole('button', {
        name: /Need other Housing help too/,
      });
      await expect(header).toBeVisible({ timeout: ASYNC_UI_TIMEOUT_MS });
      const next = page.getByText(/^Continue/).first();
      await page.waitForTimeout(QUESTION_SETTLE_MS);
      if (!(await sleepTonight.isVisible())) await header.click();
      await sleepTonight.click();
      await expect(next).toBeVisible({ timeout: ASYNC_UI_TIMEOUT_MS });
      await next.click();
      await expect(page).toHaveURL(/needs=/, { timeout: ASYNC_UI_TIMEOUT_MS });
      await waitForSearchResultsSettled(page);
      if (viewport.width < PHONE_MAX_WIDTH) {
        await page
          .getByTestId('results-view-toggle')
          .getByRole('button', { name: 'Map' })
          .click();
      } else {
        await waitForMapPinsLoaded(page);
      }

      const map = getSearchMap(page);
      const shared = map.locator(
        '[data-testid="map-point"]:not([data-resources="1"])',
      );
      await expect
        .poll(() => shared.count(), { timeout: ASYNC_UI_TIMEOUT_MS })
        .toBeGreaterThan(0);

      await expect
        .poll(() => getSearchMapNumber(page, 'data-shown-counts'), {
          timeout: ASYNC_UI_TIMEOUT_MS,
        })
        .toBeGreaterThan(0);
    });
  });
}
