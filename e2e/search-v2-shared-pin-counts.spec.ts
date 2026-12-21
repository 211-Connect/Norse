import {
  expect,
  getSearchMap,
  getSearchMapNumber,
  LOCALE,
  siteUrl,
  test,
  waitForMapPinsLoaded,
  waitForSearchResultsSettled,
} from './helpers';
import { ASYNC_UI_TIMEOUT_MS } from './timeouts';

/**
 * Lucas's walk path: 'homeless' near Seattle, then the How soon question
 * ('Today') and the Housing question that follows it ('Looks good'). Services that share an address must show
 * their count on the map, not a plain circle.
 */

const PHONE_MAX_WIDTH = 640;

const VIEWPORTS = [
  { name: '1280', width: 1280, height: 900 },
  { name: '390', width: 390, height: 844 },
];

function searchUrl(): string {
  const url = new URL(siteUrl(`${LOCALE}/search`));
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
      const question = page
        .getByTestId('search-refine-question')
        .filter({ visible: true });
      await expect(question).toHaveAttribute('data-question', 'urgency_ask', {
        timeout: ASYNC_UI_TIMEOUT_MS,
      });
      await question.getByRole('button', { name: 'Today' }).click();
      await expect(question).toHaveAttribute('data-question', /^broaden:/, {
        timeout: ASYNC_UI_TIMEOUT_MS,
      });
      await question.getByRole('button', { name: /^looks good$/i }).click();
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
