import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { type AreaPick, getCurrentTenant } from './fixtures/tenants';
import {
  chooseLocationFromSearchPage,
  expect,
  expectKnownProductFault,
  expectPageUrl,
  getResultTotalNumber,
  isV2SearchEnabled,
  LOCALE,
  siteDefaultRadius,
  submitSearchDialog,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * Area search (docs/area-search.md): a state, county, city or ZIP picked in
 * the location field searches its Region (`region` in the URL), starting at
 * "Area only", and the map outlines it; a radius adds the miles past its
 * outline, drawn as a lighter dashed outline. An address, or a city with no
 * Region yet, stays a point + radius search. Picks are real geocoder suggestions per
 * tenant (`TenantFixture.areaSearch`).
 */

const tenant = getCurrentTenant();
const areas = tenant.areaSearch;

function searchUrl(params: Record<string, string>): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.href;
}

const broadSearch = { query: tenant.broadQuery, query_type: 'text' };

async function openBroadSearch(page: Page) {
  await page.goto(searchUrl(broadSearch), { waitUntil: 'domcontentloaded' });
  await waitForSearchResultsSettled(page);
}

async function pickLocation(
  page: Page,
  pick: { typed: string; suggestion: string },
) {
  await chooseLocationFromSearchPage(page, pick);
  await submitSearchDialog(page);
}

const param = (page: Page, key: string) =>
  new URL(page.url()).searchParams.get(key);

function getDistanceSelect(page: Page) {
  return page.locator('#distance-select-trigger');
}

async function expectAreaSearch(page: Page, area: AreaPick) {
  await expectPageUrl(
    page,
    (url) => url.searchParams.get('region') === area.regionId,
  );
  expect(param(page, 'distance')).toBeNull();
  // Coords stay: they are the distance-sort origin.
  expect(param(page, 'coords')).not.toBeNull();

  expect(await getResultTotalNumber(page)).toBeGreaterThan(0);
  await expect(getDistanceSelect(page)).toContainText('Area only', {
    timeout: UI_SHELL_TIMEOUT_MS,
  });
  await expect(page.getByTestId('map-legend-reach')).toHaveCount(0);
  if (isV2SearchEnabled()) {
    await expect(page.getByTestId('radius-explainer')).toHaveCount(0);
  } else {
    await expect(page.getByTestId('radius-explainer')).toContainText(
      'in this area or serving it',
    );
  }

  await expect(page.getByTestId('map-legend-area')).toContainText(
    area.legendName,
    { timeout: UI_SHELL_TIMEOUT_MS },
  );
  await expect(page.getByTestId('search-map')).toHaveAttribute(
    'data-search-area',
    'shown',
    { timeout: UI_SHELL_TIMEOUT_MS },
  );
  // The outline is the search's place: no location points, and the veil over
  // the move to it is gone.
  await expect(page.getByTestId('map-area-loading')).toHaveAttribute(
    'data-shown',
    'false',
    { timeout: UI_SHELL_TIMEOUT_MS },
  );
  await expect(page.getByTestId('map-search-location')).toHaveCount(0);
  await expect(page.getByTestId('map-user-location')).toHaveCount(0);
  await expect(page.getByTestId('map-legend-search-location')).toHaveCount(0);
}

async function expectPointSearch(page: Page) {
  await expectPageUrl(page, (url) => url.searchParams.has('coords'));
  expect(param(page, 'region')).toBeNull();
  expect(await getResultTotalNumber(page)).toBeGreaterThan(0);
  await expect(getDistanceSelect(page)).toBeVisible({
    timeout: UI_SHELL_TIMEOUT_MS,
  });
  await expect(page.getByTestId('map-legend-area')).toHaveCount(0);
  // Says the results serve the point, so "Any" listing more isn't a surprise.
  await expect(page.getByTestId('radius-explainer')).toContainText(
    'serve this location',
  );
  await expect(page.getByTestId('search-map')).not.toHaveAttribute(
    'data-search-area',
    'shown',
  );
  // The searched point is on the map, yellow, and in the legend.
  await expect(page.getByTestId('map-search-location')).toBeAttached({
    timeout: UI_SHELL_TIMEOUT_MS,
  });
  await expect(page.getByTestId('map-legend-search-location')).toBeVisible();
}

const AREA_KINDS = ['state', 'county', 'zip', 'city'] as const;

const V2_AREA_STEPS_NOT_WRITTEN =
  'Known failure (test): these steps drive the v1 search dialog and the v1 radius text. The v2 steps are not written: Lucas has not said what each pick shows. v2 picks are checked in search-v2-location-box.spec.ts.';

test('area search on a v2 site: the v1 steps do not run, so they are pinned', async ({
  page,
}) => {
  test.skip(!isV2SearchEnabled(), 'v1 sites run the area steps below');
  await openBroadSearch(page);
  await chooseLocationFromSearchPage(page, areas.city ?? areas.state);
  await expectKnownProductFault(
    () => submitSearchDialog(page),
    V2_AREA_STEPS_NOT_WRITTEN,
    /search-dialog/,
  );
});

test.describe('Area search', () => {
  test.skip(isV2SearchEnabled(), V2_AREA_STEPS_NOT_WRITTEN);

  for (const kind of AREA_KINDS) {
    test(`picking a ${kind} searches its Region, "Area only", and outlines it`, async ({
      page,
    }) => {
      const area = areas[kind];
      test.skip(!area, `no ${kind} Regions seeded for ${tenant.key} yet`);

      await openBroadSearch(page);
      await pickLocation(page, area!);
      await expectAreaSearch(page, area!);
    });
  }

  test('a radius searches past the outline and draws it', async ({ page }) => {
    const total = async () => getResultTotalNumber(page);
    await openBroadSearch(page);
    await pickLocation(page, areas.county);
    await expectAreaSearch(page, areas.county);
    const areaOnly = await total();

    // The tenant's first radius past "Area only".
    await getDistanceSelect(page).click();
    const option = page.getByRole('option').nth(1);
    await expect(option).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
    const miles = (await option.innerText()).match(/\d+/)?.[0];
    expect(miles).toBeTruthy();
    await option.click();

    await expectPageUrl(
      page,
      (url) => url.searchParams.get('distance') === miles,
    );
    expect(param(page, 'region')).toBe(areas.county.regionId);
    await waitForSearchResultsSettled(page);
    // Adding miles never removes results.
    expect(await total()).toBeGreaterThanOrEqual(areaOnly);
    await expect(page.getByTestId('map-legend-reach')).toContainText(
      `${miles} miles`,
      { timeout: UI_SHELL_TIMEOUT_MS },
    );
    await expect(page.getByTestId('radius-explainer')).toContainText(
      `within ${miles} miles of this area, or serving it`,
    );
    await expect(page.getByTestId('search-map')).toHaveAttribute(
      'data-search-reach',
      'shown',
      { timeout: UI_SHELL_TIMEOUT_MS },
    );
  });

  test('picking an address stays a point search with a radius', async ({
    page,
  }) => {
    await openBroadSearch(page);
    await pickLocation(page, areas.address);
    await expectPointSearch(page);
  });

  // A new visitor who picks a street address wants nearby services first, not the whole country.
  test('a picked address starts at the radius of the site', async ({
    page,
  }) => {
    const miles = siteDefaultRadius();
    await openBroadSearch(page);
    await pickLocation(page, areas.address);
    await expectPageUrl(page, (url) => url.searchParams.has('coords'));
    await expect
      .poll(() => param(page, 'distance'), { timeout: SEARCH_NAV_TIMEOUT_MS })
      .toBe(miles === 0 ? null : String(miles));
  });

  test('a city with no Region yet falls back to a point search', async ({
    page,
  }) => {
    test.skip(
      !areas.unseededCity,
      `no unseeded city fixture for ${tenant.key}`,
    );

    await openBroadSearch(page);
    await pickLocation(page, areas.unseededCity!);
    await expectPointSearch(page);
  });

  test('replacing an area with an address drops the Region', async ({
    page,
  }) => {
    await openBroadSearch(page);
    await pickLocation(page, areas.county);
    await expectAreaSearch(page, areas.county);

    await pickLocation(page, areas.address);
    await expectPointSearch(page);
  });

  test('pagination and the next search keep the Region', async ({ page }) => {
    await openBroadSearch(page);
    await pickLocation(page, areas.county);
    await expectAreaSearch(page, areas.county);

    const nextPage = page.getByRole('link', { name: /go to next page/i });
    test.skip((await nextPage.count()) === 0, 'one page of results only');
    await expect(nextPage.first()).toHaveAttribute(
      'href',
      new RegExp(`region=${encodeURIComponent(areas.county.regionId)}`),
    );
  });

  test('a deep link with an area location and no coords gets its Region', async ({
    page,
  }) => {
    await page.goto(
      searchUrl({ ...broadSearch, location: areas.county.suggestion }),
      { waitUntil: 'domcontentloaded' },
    );

    await expect
      .poll(() => param(page, 'region'), { timeout: SEARCH_NAV_TIMEOUT_MS })
      .toBe(areas.county.regionId);
    await waitForSearchResultsSettled(page);
    await expectAreaSearch(page, areas.county);
  });

  test('a returning visitor gets their saved area back, without a radius', async ({
    page,
  }) => {
    await openBroadSearch(page);
    await pickLocation(page, areas.county);
    await expectAreaSearch(page, areas.county);

    // A fresh link with no location: the middleware restores the saved one.
    await page.goto(searchUrl(broadSearch), { waitUntil: 'domcontentloaded' });
    await expect
      .poll(() => param(page, 'region'), { timeout: SEARCH_NAV_TIMEOUT_MS })
      .toBe(areas.county.regionId);
    await waitForSearchResultsSettled(page);
    await expectAreaSearch(page, areas.county);
  });

  test('an area link moves the map once, to the outline', async ({ page }) => {
    // A real area link, as the search dialog and the widget write it: location,
    // region and coords. The server geocodes a location-only link into one.
    await page.goto(
      searchUrl({ ...broadSearch, location: areas.county.suggestion }),
      { waitUntil: 'domcontentloaded' },
    );
    await expect
      .poll(() => param(page, 'region'), { timeout: SEARCH_NAV_TIMEOUT_MS })
      .toBe(areas.county.regionId);
    const areaLink = page.url();
    expect(param(page, 'coords')).not.toBeNull();

    // Opened fresh, the map mounts once and must fit once.
    await page.goto(areaLink, { waitUntil: 'domcontentloaded' });
    await waitForSearchResultsSettled(page);
    await expectAreaSearch(page, areas.county);

    // Fitting the results first, then the outline, is the jump this guards.
    await expect(page.getByTestId('search-map')).toHaveAttribute(
      'data-fit-count',
      '1',
    );
  });

  test('a shared area link never takes a radius from the visitor cookie', async ({
    page,
    context,
  }) => {
    await context.addCookies([
      { name: 'user-pref-distance', value: '30', url: baseURL },
    ]);

    await page.goto(
      searchUrl({
        ...broadSearch,
        location: areas.county.suggestion,
        region: areas.county.regionId,
      }),
      { waitUntil: 'domcontentloaded' },
    );
    await waitForSearchResultsSettled(page);

    expect(param(page, 'distance')).toBeNull();
    await expect(page.getByTestId('map-legend-area')).toContainText(
      areas.county.legendName,
      { timeout: UI_SHELL_TIMEOUT_MS },
    );
  });

  test('an invalid region id is replaced by the geocoded one', async ({
    page,
  }) => {
    await page.goto(
      searchUrl({
        ...broadSearch,
        location: areas.county.suggestion,
        region: 'county:nope',
      }),
      { waitUntil: 'domcontentloaded' },
    );

    // The id is dropped, so the location is geocoded as a deep link.
    await expect
      .poll(() => param(page, 'region'), { timeout: SEARCH_NAV_TIMEOUT_MS })
      .toBe(areas.county.regionId);
    await waitForSearchResultsSettled(page);
    await expectAreaSearch(page, areas.county);
  });
});

/**
 * The map's location points (docs/map-pins.md): the searched point yellow, the
 * device green only once the visitor has allowed it, one of them when they
 * are the same place.
 */
test.describe('Search map location points', () => {
  test.skip(isV2SearchEnabled(), V2_AREA_STEPS_NOT_WRITTEN);

  async function searchAnAddress(page: Page) {
    await openBroadSearch(page);
    await pickLocation(page, areas.address);
    await expectPointSearch(page);
  }

  const searchedPoint = (page: Page) => {
    const [longitude, latitude] = (param(page, 'coords') ?? '')
      .split(',')
      .map(Number);
    return { longitude, latitude };
  };

  test('a radius outlines its circle around the searched point', async ({
    page,
  }) => {
    await searchAnAddress(page);
    const url = new URL(page.url());
    url.searchParams.set('distance', '10');
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await waitForSearchResultsSettled(page);

    const map = page.getByTestId('search-map');
    await expect(map).toHaveAttribute('data-search-radius', 'shown', {
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await expect(map).not.toHaveAttribute('data-search-area', 'shown');
    await expect(page.getByTestId('map-legend-radius')).toContainText('10');
    // The circle frames the view, once.
    await expect(map).toHaveAttribute('data-fit-count', '1');
  });

  test('"Any" radius draws no circle', async ({ page }) => {
    await searchAnAddress(page);
    const url = new URL(page.url());
    url.searchParams.set('distance', '0');
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await waitForSearchResultsSettled(page);

    await expect(page.getByTestId('map-search-location')).toBeAttached({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await expect(page.getByTestId('map-legend-radius')).toHaveCount(0);
    await expect(page.getByTestId('search-map')).not.toHaveAttribute(
      'data-search-radius',
      'shown',
    );
  });

  test('an allowed device far from the search shows both points', async ({
    page,
    context,
  }) => {
    await searchAnAddress(page);
    const { longitude, latitude } = searchedPoint(page);

    // About 50 km away: a different place.
    await context.setGeolocation({ longitude, latitude: latitude + 0.45 });
    await context.grantPermissions(['geolocation'], {
      origin: new URL(page.url()).origin,
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForSearchResultsSettled(page);

    await expect(page.getByTestId('map-user-location')).toBeAttached({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await expect(page.getByTestId('map-search-location')).toBeAttached();
    await expect(page.getByTestId('map-legend-user-location')).toBeVisible();
    await expect(page.getByTestId('map-legend-search-location')).toBeVisible();
  });

  test('an allowed device at the searched point shows one point', async ({
    page,
    context,
  }) => {
    await searchAnAddress(page);

    await context.setGeolocation(searchedPoint(page));
    await context.grantPermissions(['geolocation'], {
      origin: new URL(page.url()).origin,
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForSearchResultsSettled(page);

    await expect(page.getByTestId('map-user-location')).toBeAttached({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await expect(page.getByTestId('map-search-location')).toHaveCount(0);
    await expect(page.getByTestId('map-legend-search-location')).toHaveCount(0);
  });
});
