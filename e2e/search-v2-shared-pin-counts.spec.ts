import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  getSearchMap,
  getSearchMapNumber,
  LOCALE,
  test,
  waitForMapPinsLoaded,
  waitForSearchResultsSettled,
} from './helpers';
import { ASYNC_UI_TIMEOUT_MS } from './timeouts';
import { locatedIds } from './v2-api/list-answer';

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

    // Fails 2026-12-24 (Norse ac7337924, Norse-API bc6fc22d): (390 and 1280) a shared address does not show its count. Also fails on development; cause not examined.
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

const LIST_LIMIT = 200;

const PINS_PARAMS = {
  coords: '-122.3321,47.6062',
  location: 'Seattle',
  locale: LOCALE,
};

test.describe('the map pins are the located places of the list', () => {
  test.setTimeout(120_000);

  // Fails 2026-12-24 (Norse ac7337924, Norse-API bc6fc22d): one search names more places on the pins than in the list (360 where the limit is 200). Not compared with development.
  test('KNOWN FAILURE: pins and list name different places for one search', async ({
    request,
  }) => {
    const tenant = getCurrentTenant();
    test.skip(
      tenant.key !== 'WA',
      'the pinned difference is measured on WA data',
    );
    const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
    const search = new URLSearchParams({
      query: tenant.broadQuery,
      ...PINS_PARAMS,
      limit: String(LIST_LIMIT),
    });
    const list = await request.get(`${base}api/v2-search?${search}`);
    expect(list.ok()).toBe(true);
    const answer = await list.json();
    expect(answer.total_items).toBeLessThanOrEqual(LIST_LIMIT);
    const listed = new Set<string>(locatedIds(answer));
    const pinsResponse = await request.get(
      `${base}api/search-pins?v2=1&${new URLSearchParams({ query: tenant.broadQuery, ...PINS_PARAMS })}`,
    );
    expect(pinsResponse.ok()).toBe(true);
    const pinned = new Set<string>(
      (await pinsResponse.json()).pins.map((pin: { id: string }) => pin.id),
    );
    expect(listed.size).toBeGreaterThan(0);
    expect(pinned.size).toBeGreaterThan(0);
    const onlyPins = [...pinned].filter((id) => !listed.has(id));
    const onlyList = [...listed].filter((id) => !pinned.has(id));
    expect(
      { onlyPins: onlyPins.length > 0, onlyList: onlyList.length > 0 },
      'Norse-API: /v2/search/pins and /v2/search return different sets for the same call; when this fails the sets match: rename the test and remove this pin',
    ).toEqual({ onlyPins: true, onlyList: true });
  });
});
