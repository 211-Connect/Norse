import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  chooseLocationFromSearchPage,
  clickUntilSearchDialogOpens,
  expect,
  expectPageUrl,
  getLocationBelowSearch,
  isV2SearchEnabled,
  LOCALE,
  submitSearchDialog,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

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

const RADIUS_YELLOW = 'rgb(234, 179, 8)';
const V2_RADIUS_KNOWN_FAILURE =
  'known failure: the v2 radius outline is blue, not yellow (Norse PR #1451, step v2-wide-preview-2 item 7)';

function searchUrl(params: Record<string, string>): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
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

async function pickAddress(page: Page) {
  await chooseLocationFromSearchPage(page, areas.address);
  await submitSearchDialog(page);
  await expectPageUrl(page, (url) => url.searchParams.has('coords'));
}

function coordsOf(page: Page) {
  const [longitude, latitude] = (param(page, 'coords') ?? '')
    .split(',')
    .map(Number);
  return { longitude, latitude };
}

async function searchFromMyLocation(
  page: Page,
  context: import('@playwright/test').BrowserContext,
) {
  await openBroadSearch(page);
  await pickAddress(page);
  const deviceAt = coordsOf(page);
  await page.goto(searchUrl({ query: tenant.broadQuery, query_type: 'text' }), {
    waitUntil: 'domcontentloaded',
  });
  await waitForSearchResultsSettled(page);
  expect(param(page, 'coords')).toBeNull();

  await context.setGeolocation(deviceAt);
  await context.grantPermissions(['geolocation'], {
    origin: new URL(page.url()).origin,
  });
  await clickUntilSearchDialogOpens(page, getLocationBelowSearch(page));
  await page.getByRole('button', { name: /use my location/i }).click();
  await expectPageUrl(page, (url) => url.searchParams.has('coords'), {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  return deviceAt;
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

const radiusSwatch = (page: Page) =>
  page.getByTestId('map-legend-radius').locator('span.border-dashed').first();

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

async function drawnZoom(page: Page) {
  return Number((await searchMap(page).getAttribute('data-map-zoom')) ?? NaN);
}

test.describe('Map outline of a radius around the visitor’s location', () => {
  test('a radius draws a circle around the point, and a new radius redraws it', async ({
    page,
    context,
  }) => {
    const deviceAt = await searchFromMyLocation(page, context);
    const coords = coordsOf(page);
    expect(coords.longitude).toBeCloseTo(deviceAt.longitude, 2);
    expect(coords.latitude).toBeCloseTo(deviceAt.latitude, 2);

    const [smaller, larger] = (await radiusOptions(page))
      .map(Number)
      .filter((miles) => miles > 0)
      .sort((a, b) => a - b)
      .slice(0, 2)
      .map(String);
    expect(smaller, 'two radius options above "Any"').toBeTruthy();
    expect(larger, 'two radius options above "Any"').toBeTruthy();

    await pickRadius(page, smaller);
    await expect(searchMap(page)).toHaveAttribute(
      'data-search-radius',
      'shown',
      { timeout: UI_SHELL_TIMEOUT_MS },
    );
    await expect(searchMap(page)).not.toHaveAttribute(
      'data-search-area',
      'shown',
    );
    await openLegend(page);
    await expect(page.getByTestId('map-legend-radius')).toContainText(smaller);
    await expect(page.getByTestId('map-search-location')).toBeAttached();
    const zoomAtSmaller = await drawnZoom(page);
    expect(zoomAtSmaller).toBeGreaterThan(0);

    await pickRadius(page, larger);
    await expect(searchMap(page)).toHaveAttribute(
      'data-search-radius',
      'shown',
      { timeout: UI_SHELL_TIMEOUT_MS },
    );
    await expect(page.getByTestId('map-legend-radius')).toContainText(larger);
    expect(param(page, 'coords')).toBe(
      `${coords.longitude},${coords.latitude}`,
    );
    await expect
      .poll(() => drawnZoom(page), { timeout: UI_SHELL_TIMEOUT_MS })
      .toBeLessThan(zoomAtSmaller);
  });

  test('the radius outline is yellow', async ({ page, context }) => {
    await searchFromMyLocation(page, context);
    const [miles] = (await radiusOptions(page))
      .map(Number)
      .filter((value) => value > 0)
      .map(String);
    expect(miles, 'a radius option above "Any"').toBeTruthy();
    await pickRadius(page, miles);
    await expect(searchMap(page)).toHaveAttribute(
      'data-search-radius',
      'shown',
      { timeout: UI_SHELL_TIMEOUT_MS },
    );
    await openLegend(page);
    await expect(radiusSwatch(page)).toBeVisible();

    test.fail(isV2SearchEnabled(), V2_RADIUS_KNOWN_FAILURE);
    await expect(radiusSwatch(page)).toHaveCSS(
      'border-top-color',
      RADIUS_YELLOW,
    );
  });
});

test.describe('Map outline of a searched town or ZIP', () => {
  test('a Region search draws the Region outline and no radius circle', async ({
    page,
  }) => {
    await openBroadSearch(page);
    await chooseLocationFromSearchPage(page, region);
    await submitSearchDialog(page);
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
});
