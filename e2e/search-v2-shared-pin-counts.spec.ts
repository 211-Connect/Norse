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
 * The path: 'homeless' near Seattle with the need 'A Place to Sleep
 * Tonight'. Services that share an address must show their count on the map,
 * not a plain circle.
 */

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
  url.searchParams.set('needs', 'N-HOU-01');
  return url.href;
}

for (const viewport of VIEWPORTS) {
  test.describe(`shared-address pins on the walk path at ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    // A person wants to see how many services share one address.
    test('a shared address shows its count', async ({ page }) => {
      await page.goto(searchUrl());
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

const LIST_PAGE = 100;

const PINS_PARAMS = {
  coords: '-122.3321,47.6062',
  location: 'Seattle',
  locale: LOCALE,
};

// A person expects each place in the list to be on the map, and the map to
// show no service that the list does not have.
test.describe('the map pins are the located places of the list', () => {
  test.setTimeout(120_000);

  for (const [list, cutoff] of [
    ['Best', {}],
    ['All', { relevance_cutoff: 'loose' }],
  ] as const) {
    test(`every place of the ${list} list has a pin and every pin belongs to a service of it`, async ({
      request,
    }) => {
      const tenant = getCurrentTenant();
      test.skip(tenant.key !== 'WA', 'needs the Washington v2 data');
      const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
      const search = new URLSearchParams({
        query: tenant.broadQuery,
        ...PINS_PARAMS,
        ...cutoff,
        limit: String(LIST_PAGE),
      });
      const listed = new Set<string>();
      const services = new Set<string>();
      for (let page = 1, total = 1; (page - 1) * LIST_PAGE < total; page++) {
        search.set('page', String(page));
        const list = await request.get(`${base}api/v2-search?${search}`);
        expect(list.ok()).toBe(true);
        const answer = await list.json();
        total = answer.total_items;
        for (const id of locatedIds(answer)) listed.add(id);
        for (const result of answer.results) services.add(result.group_key);
      }
      const pinsResponse = await request.get(
        `${base}api/search-pins?v2=1&${new URLSearchParams({ query: tenant.broadQuery, ...PINS_PARAMS, ...cutoff })}`,
      );
      expect(pinsResponse.ok()).toBe(true);
      const pins: { id: string; groupKey: string }[] = (
        await pinsResponse.json()
      ).pins;
      const pinned = new Set(pins.map((pin) => pin.id));
      expect(listed.size).toBeGreaterThan(0);
      expect(
        [...listed].filter((id) => !pinned.has(id)),
        'listed places without a pin',
      ).toEqual([]);
      expect(
        pins.filter((pin) => !services.has(pin.groupKey)).map((pin) => pin.id),
        'pins of services that the list does not have',
      ).toEqual([]);
    });
  }
});
