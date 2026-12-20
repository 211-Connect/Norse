import type { APIRequestContext, Browser, Page } from '@playwright/test';

import { getCurrentTenant } from './fixtures/tenants';
import {
  clickUntilSearchDialogOpens,
  boundsOfGeometry,
  readSearchOutlines,
  type LonLatBounds,
  type SearchOutlines,
  vertexDistancesInMiles,
  expect,
  newBypassContext,
  siteUrl,
  expectPageUrl,
  getLocationBelowSearch,
  isSearchResultsListUrl,
  isV2SearchEnabled,
  LOCALE,
  submitSearchDialog,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import {
  AUTOCOMPLETE_TIMEOUT_MS,
  PRESENCE_PROBE_TIMEOUT_MS,
  SEARCH_NAV_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
} from './timeouts';

/**
 * The map outlines what was searched: a point (the visitor's own location)
 * with a radius draws a yellow dashed circle around that point, and a new
 * radius redraws it; a Region search (town or ZIP) draws the Region's outline.
 * The map is a canvas, so the outline is read from the map's data attributes
 * and the legend swatch colour, never from a screenshot.
 */

const tenant = getCurrentTenant();
const areas = tenant.areaSearch;
const region = areas.city ?? areas.zip;

const MOBILE_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const PHONE_MAX_WIDTH = 768;
const PHONE_RADIUS_MILES = '10';
const PHONE_VIEWPORT = { width: 390, height: 844 };
const DESKTOP_VIEWPORT = { width: 1280, height: 720 };
const SHAPE_TOLERANCE_DEGREES = 1e-4;
const RADIUS_YELLOW = '#eab308';
const REGION_BLUE = '#2563eb';
const REACH_BLUE = '#60a5fa';
const V2_RADIUS_KNOWN_FAILURE =
  'known failure: the v2 radius outline on the map layer is #60a5fa (light blue), not yellow #eab308 (Norse PR #1451, step v2-wide-preview-2 item 7)';

function searchUrl(params: Record<string, string>): string {
  const url = new URL(siteUrl(`${LOCALE}/search`));
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.href;
}

const param = (page: Page, key: string) =>
  new URL(page.url()).searchParams.get(key);

const distanceSelect = (page: Page) => page.locator('#distance-select-trigger');
const searchMap = (page: Page) => page.getByTestId('search-map');

async function openBroadSearch(page: Page) {
  await page.goto(searchUrl({ query: tenant.broadQuery, query_type: 'text' }), {
    waitUntil: 'domcontentloaded',
  });
  await waitForSearchResultsSettled(page);
}

function coordsOf(page: Page) {
  const [longitude, latitude] = (param(page, 'coords') ?? '')
    .split(',')
    .map(Number);
  return { longitude, latitude };
}

const locationButton = (page: Page) =>
  isV2SearchEnabled()
    ? page
        .getByRole('button', { name: /^(add your location|change location)/i })
        .first()
    : getLocationBelowSearch(page);

async function openLocationInput(page: Page) {
  const button = locationButton(page);
  if (!isV2SearchEnabled()) {
    await clickUntilSearchDialogOpens(page, button);
    return;
  }
  const locationInput = page.locator('#location-input:visible').first();
  await expect(async () => {
    if (!(await locationInput.isVisible())) {
      await button.click({ timeout: PRESENCE_PROBE_TIMEOUT_MS });
    }
    await expect(locationInput).toBeVisible({
      timeout: PRESENCE_PROBE_TIMEOUT_MS,
    });
  }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
}

async function pickPlace(
  page: Page,
  { typed, suggestion }: { typed: string; suggestion: string },
) {
  await openLocationInput(page);
  const locationInput = page.locator('#location-input:visible').first();
  await locationInput.fill(typed);
  const option = page
    .getByTestId('autocomplete-listbox')
    .getByTestId('autocomplete-option')
    .filter({ hasText: suggestion });
  await expect(option.first()).toBeVisible({
    timeout: AUTOCOMPLETE_TIMEOUT_MS,
  });
  await option.first().click();
  await finishLocationPick(page);
}

async function finishLocationPick(page: Page) {
  if (!isV2SearchEnabled()) {
    await submitSearchDialog(page);
    return;
  }
  const skipQuestions = page.getByTestId('guide-see-results');
  await expect
    .poll(
      async () =>
        isSearchResultsListUrl(new URL(page.url())) ||
        (await skipQuestions.isVisible()),
      { timeout: SEARCH_NAV_TIMEOUT_MS },
    )
    .toBe(true);
  if (await skipQuestions.isVisible()) await skipQuestions.click();
  await expectPageUrl(page, isSearchResultsListUrl);
  await waitForSearchResultsSettled(page);
}

async function searchFromMyLocation(
  browser: Browser,
  page: Page,
  viewport?: { width: number; height: number },
) {
  await openBroadSearch(page);
  await pickPlace(page, areas.address);
  await expectPageUrl(page, (url) => url.searchParams.has('coords'));
  const deviceAt = coordsOf(page);

  const context = await newBypassContext(browser, {
    userAgent: MOBILE_USER_AGENT,
    geolocation: deviceAt,
    permissions: ['geolocation'],
    ...(viewport && { viewport, isMobile: true, hasTouch: true }),
  });
  const devicePage = await context.newPage();
  await openBroadSearch(devicePage);
  expect(param(devicePage, 'coords')).toBeNull();

  await openLocationInput(devicePage);
  const locationInput = devicePage.locator('#location-input:visible').first();
  const before = await locationInput.inputValue();
  await devicePage.getByRole('button', { name: /use my location/i }).click();
  if (!isV2SearchEnabled()) {
    await expect(
      locationInput,
      'the geocoded location is filled in the dialog',
    ).not.toHaveValue(before, { timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(locationInput).not.toHaveValue('');
  }
  await finishLocationPick(devicePage);
  await expectPageUrl(devicePage, (url) => url.searchParams.has('coords'), {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  return { context, devicePage, deviceAt };
}

const POINT = {
  location: '600 4th Ave, Seattle',
  coords: '-122.33008,47.603859',
};

async function addressPoint(browser: Browser): Promise<typeof POINT> {
  const context = await newBypassContext(browser, {
    viewport: DESKTOP_VIEWPORT,
    isMobile: false,
    hasTouch: false,
  });
  try {
    const page = await context.newPage();
    await openBroadSearch(page);
    await pickPlace(page, areas.address);
    await expectPageUrl(page, (url) => url.searchParams.has('coords'));
    return {
      location: param(page, 'location') ?? areas.address.suggestion,
      coords: param(page, 'coords')!,
    };
  } finally {
    await context.close();
  }
}

async function openPointSearch(page: Page, distance?: string, point = POINT) {
  await page.goto(
    searchUrl({
      query: tenant.broadQuery,
      query_type: 'text',
      location: point.location,
      coords: point.coords,
      ...(distance && { distance }),
    }),
    { waitUntil: 'domcontentloaded' },
  );
  await waitForSearchResultsSettled(page);
}

function centreOf({ coords }: typeof POINT) {
  const [longitude, latitude] = coords.split(',').map(Number);
  return { longitude, latitude };
}

const POINT_CENTRE = centreOf(POINT);

async function withDevicePage(
  browser: Browser,
  seedPage: Page,
  body: (
    page: Page,
    deviceAt: { longitude: number; latitude: number },
  ) => Promise<void>,
  viewport?: { width: number; height: number },
) {
  const { context, devicePage, deviceAt } = await searchFromMyLocation(
    browser,
    seedPage,
    viewport,
  );
  try {
    await body(devicePage, deviceAt);
  } finally {
    await context.close();
  }
}

async function radiusOptions(page: Page): Promise<string[]> {
  await distanceSelect(page).click();
  const options = page.getByRole('option');
  await expect(options.first()).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  const miles = (await options.allInnerTexts())
    .map((text) => text.match(/\d+/)?.[0])
    .filter((value): value is string => Boolean(value));
  await page.keyboard.press('Escape');
  return miles;
}

async function firstRadii(page: Page, count: number): Promise<string[]> {
  const radii = (await radiusOptions(page))
    .map(Number)
    .filter((miles) => miles > 0)
    .sort((a, b) => a - b)
    .slice(0, count)
    .map(String);
  expect(radii, `${count} radius options above "Any"`).toHaveLength(count);
  return radii;
}

async function pickRadius(page: Page, miles: string) {
  await distanceSelect(page).click();
  await page
    .getByRole('option', { name: new RegExp(`\\b${miles}\\b`) })
    .first()
    .click();
  await expectPageUrl(
    page,
    (url) => url.searchParams.get('distance') === miles,
  );
  await waitForSearchResultsSettled(page);
}

async function showMap(page: Page) {
  if (page.viewportSize()!.width >= PHONE_MAX_WIDTH) return;
  if (!isV2SearchEnabled()) {
    await searchMap(page).scrollIntoViewIfNeeded();
    return;
  }
  const toggle = page.getByTestId('results-view-toggle');
  await expect(toggle).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  await expect(async () => {
    const button = toggle.getByRole('button', { name: 'Map' });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true', {
      timeout: PRESENCE_PROBE_TIMEOUT_MS,
    });
  }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
}

async function openLegend(page: Page) {
  const legend = page.getByTestId('map-legend');
  await expect(legend).toBeAttached({ timeout: UI_SHELL_TIMEOUT_MS });
  if (!(await legend.isVisible())) {
    await page
      .locator(`button[aria-controls="${await legend.getAttribute('id')}"]`)
      .click();
  }
  await expect(legend).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
}

type Point = { longitude: number; latitude: number };

async function expectRadiusLayer(page: Page, miles: string, centre: Point) {
  const distances = async () => {
    const { area } = await readSearchOutlines(page);
    return area
      ? vertexDistancesInMiles(area.geometry, centre)
      : { min: NaN, max: NaN };
  };
  const expected = Number(miles);
  await expect
    .poll(async () => (await distances()).max / expected, {
      timeout: UI_SHELL_TIMEOUT_MS,
      message: `the farthest point of the drawn circle is ${miles} mi from the person`,
    })
    .toBeCloseTo(1, 1);
  await expect
    .poll(async () => (await distances()).min / expected, {
      timeout: UI_SHELL_TIMEOUT_MS,
      message: `the nearest point of the drawn circle is ${miles} mi from the person`,
    })
    .toBeCloseTo(1, 1);
  const { area } = await readSearchOutlines(page);
  expect(area!.dash, 'the circle is dashed').toBeTruthy();
}

const radiusShown = (page: Page) =>
  expect(searchMap(page)).toHaveAttribute('data-search-radius', 'shown', {
    timeout: UI_SHELL_TIMEOUT_MS,
  });

test.describe('Map outline of a radius around the visitor’s location', () => {
  test('a radius draws a circle of the picked size around the point, and a new radius redraws it', async ({
    browser,
    page: seedPage,
  }) => {
    await withDevicePage(browser, seedPage, async (page, deviceAt) => {
      const centre = coordsOf(page);
      expect(centre.longitude).toBeCloseTo(deviceAt.longitude, 2);
      expect(centre.latitude).toBeCloseTo(deviceAt.latitude, 2);
      const [smaller, larger] = await firstRadii(page, 2);

      await pickRadius(page, smaller);
      await radiusShown(page);
      await expect(searchMap(page)).not.toHaveAttribute(
        'data-search-area',
        'shown',
      );
      await openLegend(page);
      await expect(page.getByTestId('map-legend-radius')).toContainText(
        new RegExp(`\\b${smaller}\\b`),
      );
      await expect(page.getByTestId('map-user-location')).toBeAttached({
        timeout: UI_SHELL_TIMEOUT_MS,
      });
      await expectRadiusLayer(page, smaller, centre);

      await pickRadius(page, larger);
      await expect(page.getByTestId('map-legend-radius')).toContainText(
        new RegExp(`\\b${larger}\\b`),
      );
      expect(param(page, 'coords')).toBe(
        `${centre.longitude},${centre.latitude}`,
      );
      await expectRadiusLayer(page, larger, centre);
    });
  });

  test('the circle survives a reload', async ({ page }) => {
    await openPointSearch(page);
    const [miles] = await firstRadii(page, 1);
    await pickRadius(page, miles);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForSearchResultsSettled(page);
    await radiusShown(page);
    await expectRadiusLayer(page, miles, POINT_CENTRE);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: PHONE_VIEWPORT, isMobile: true, hasTouch: true });

    test('the circle is the picked size too', async ({ browser, page }) => {
      const point = await addressPoint(browser);
      await openPointSearch(page, PHONE_RADIUS_MILES, point);
      await expect(
        page.getByTestId('resource-link').first(),
        `results within ${PHONE_RADIUS_MILES} mi of ${point.location}`,
      ).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
      await showMap(page);
      await radiusShown(page);
      await expectRadiusLayer(page, PHONE_RADIUS_MILES, centreOf(point));
    });
  });

  test('the radius outline is yellow', async ({ page }) => {
    await openPointSearch(page);
    const [miles] = await firstRadii(page, 1);
    await pickRadius(page, miles);
    await radiusShown(page);
    await expectRadiusLayer(page, miles, POINT_CENTRE);
    const { area } = await readSearchOutlines(page);

    test.fail(isV2SearchEnabled(), V2_RADIUS_KNOWN_FAILURE);
    expect(area!.color.toLowerCase(), 'the line colour of the map layer').toBe(
      RADIUS_YELLOW,
    );
  });
});

async function regionGeometry(
  request: APIRequestContext,
  regionId: string,
  distance?: string,
) {
  const query = new URLSearchParams({ id: regionId, locale: LOCALE });
  if (distance) query.set('distance', distance);
  const response = await request.get(siteUrl(`api/region-area?${query}`));
  expect(
    response.ok(),
    `the area outline answers (HTTP ${response.status()})`,
  ).toBe(true);
  return boundsOfGeometry(await response.json());
}

function expectSameBox(
  label: string,
  actual: LonLatBounds,
  expected: LonLatBounds,
) {
  for (const side of ['west', 'south', 'east', 'north'] as const) {
    expect(actual[side], `${label}: ${side}`).toBeCloseTo(
      expected[side],
      Math.round(-Math.log10(SHAPE_TOLERANCE_DEGREES)),
    );
  }
}

function expectInside(
  label: string,
  inner: LonLatBounds,
  view: SearchOutlines['view'],
) {
  const [west, south, east, north] = view;
  expect(inner.west, `${label} west edge in view`).toBeGreaterThanOrEqual(west);
  expect(inner.south, `${label} south edge in view`).toBeGreaterThanOrEqual(
    south,
  );
  expect(inner.east, `${label} east edge in view`).toBeLessThanOrEqual(east);
  expect(inner.north, `${label} north edge in view`).toBeLessThanOrEqual(north);
}

async function openRegionSearch(
  page: Page,
  outline: LonLatBounds,
  extra: Record<string, string> = {},
) {
  const centre = [
    (outline.west + outline.east) / 2,
    (outline.south + outline.north) / 2,
  ].join(',');
  await page.goto(
    searchUrl({
      query: tenant.broadQuery,
      query_type: 'text',
      location: region.suggestion,
      coords: centre,
      region: region.regionId,
      ...extra,
    }),
    { waitUntil: 'domcontentloaded' },
  );
  await waitForSearchResultsSettled(page);
  await showMap(page);
  await expect(searchMap(page)).toHaveAttribute('data-search-area', 'shown', {
    timeout: UI_SHELL_TIMEOUT_MS,
  });
}

async function readSettledOutlines(page: Page) {
  let last = '';
  let outlines: SearchOutlines | null = null;
  await expect
    .poll(
      async () => {
        outlines = await readSearchOutlines(page);
        const now = JSON.stringify(outlines.view);
        const stable = now === last;
        last = now;
        return stable && outlines.area !== null;
      },
      { timeout: UI_SHELL_TIMEOUT_MS, intervals: [500] },
    )
    .toBe(true);
  return outlines!;
}

test.describe('Map outline of a searched town or ZIP', () => {
  test('a Region search draws the Region outline and no radius circle', async ({
    page,
  }) => {
    await openBroadSearch(page);
    await pickPlace(page, region);
    await expectPageUrl(
      page,
      (url) => url.searchParams.get('region') === region.regionId,
    );
    expect(param(page, 'distance')).toBeNull();

    await expect(searchMap(page)).toHaveAttribute('data-search-area', 'shown', {
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await expect(searchMap(page)).not.toHaveAttribute(
      'data-search-radius',
      'shown',
    );
    await openLegend(page);
    await expect(page.getByTestId('map-legend-area')).toContainText(
      region.legendName,
    );
    await expect(page.getByTestId('map-legend-radius')).toHaveCount(0);
  });

  for (const viewport of [null, PHONE_VIEWPORT]) {
    test.describe(viewport ? 'on a phone' : 'on a computer', () => {
      if (viewport) test.use({ viewport, isMobile: true, hasTouch: true });

      test('the outline layer is the Region’s own shape, blue, and whole in view', async ({
        page,
        request,
      }) => {
        const outline = await regionGeometry(request, region.regionId);
        await openRegionSearch(page, outline);
        const { area, reach, view } = await readSettledOutlines(page);

        expectSameBox(
          'the drawn outline',
          boundsOfGeometry(area!.geometry),
          outline,
        );
        expect(area!.color.toLowerCase(), 'line colour of the outline').toBe(
          REGION_BLUE,
        );
        expect(area!.dash, 'the outline is solid').toBeUndefined();
        expect(reach, 'no band without a distance').toBeNull();
        expectInside('the outline', outline, view);
      });

      test('the outline is whole after a reload', async ({ page, request }) => {
        const outline = await regionGeometry(request, region.regionId);
        await openRegionSearch(page, outline);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await showMap(page);
        const { area, view } = await readSettledOutlines(page);

        expectSameBox(
          'the drawn outline',
          boundsOfGeometry(area!.geometry),
          outline,
        );
        expectInside('the outline', outline, view);
      });

      test('within N miles keeps the outline and adds a band past it', async ({
        page,
        request,
      }) => {
        const miles = 10;
        const outline = await regionGeometry(request, region.regionId);
        const reachWanted = await regionGeometry(
          request,
          region.regionId,
          String(miles),
        );
        await openRegionSearch(page, outline, { distance: String(miles) });
        const { area, reach } = await readSettledOutlines(page);

        expectSameBox(
          'the outline stays',
          boundsOfGeometry(area!.geometry),
          outline,
        );
        expect(area!.color.toLowerCase()).toBe(REGION_BLUE);
        expect(reach, 'a band is drawn').not.toBeNull();
        const band = boundsOfGeometry(reach!.geometry);
        expectSameBox('the band', band, reachWanted);
        expect(reach!.color.toLowerCase(), 'line colour of the band').toBe(
          REACH_BLUE,
        );
        expect(reach!.dash, 'the band is dashed').toBeTruthy();

        const middle = (outline.north + outline.south) / 2;
        const degreesPerMile = 1 / 69;
        const lonPerMile = degreesPerMile / Math.cos((middle * Math.PI) / 180);
        const past = {
          west: outline.west - band.west,
          east: band.east - outline.east,
          south: outline.south - band.south,
          north: band.north - outline.north,
        };
        expect(past.west, 'band past the west edge').toBeGreaterThan(
          miles * lonPerMile * 0.5,
        );
        expect(past.east, 'band past the east edge').toBeGreaterThan(
          miles * lonPerMile * 0.5,
        );
        expect(past.south, 'band past the south edge').toBeGreaterThan(
          miles * degreesPerMile * 0.5,
        );
        expect(past.north, 'band past the north edge').toBeGreaterThan(
          miles * degreesPerMile * 0.5,
        );
        await expect(searchMap(page)).not.toHaveAttribute(
          'data-search-radius',
          'shown',
        );
      });
    });
  }
});
