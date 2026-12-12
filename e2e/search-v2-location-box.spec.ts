import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant, type PointPick } from './fixtures/tenants';
import { expect, LOCALE, test, waitForSearchResultsSettled } from './helpers';
import {
  KEYBOARD_UI_STABILITY_MS,
  SEARCH_NAV_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
} from './timeouts';

/**
 * The location box of the v2 results page: clearing, retyping, picking a new
 * place and the radius beside it. Skips for tenants without v2 search.
 */

const tenant = getCurrentTenant();
const areas = tenant.areaSearch;
const START = { location: 'Seattle', coords: '-122.3321,47.6062' };

function searchUrl(): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', START.location);
  url.searchParams.set('coords', START.coords);
  return url.href;
}

const param = (page: Page, key: string) =>
  new URL(page.url()).searchParams.get(key);

const openButton = (page: Page) =>
  page.getByRole('button', { name: /^(Change location|Add your location)/ });
const field = (page: Page) =>
  page.getByTestId('location-field').getByRole('combobox');
const clearButton = (page: Page) =>
  page.getByTestId('location-field').getByTestId('search-clear-btn');
const radius = (page: Page) => page.locator('#distance-select-trigger');

async function openLocationBox(page: Page) {
  const quick = { timeout: KEYBOARD_UI_STABILITY_MS };
  await expect(async () => {
    if (!(await field(page).isVisible())) await openButton(page).click(quick);
    await field(page).focus(quick);
    await expect(field(page)).toBeFocused(quick);
  }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
}

async function pick(page: Page, { typed, suggestion }: PointPick) {
  await openLocationBox(page);
  await clearButton(page).click();
  await field(page).pressSequentially(typed);
  await page.getByRole('option', { name: suggestion, exact: true }).click();
  await expect
    .poll(() => param(page, 'location'), { timeout: SEARCH_NAV_TIMEOUT_MS })
    .toBe(suggestion);
}

test.describe('v2 location box', () => {
  test.skip(!areas?.city, 'needs WA-style area fixtures');

  test.beforeEach(async ({ page }) => {
    await page.goto(searchUrl(), { waitUntil: 'domcontentloaded' });
    await waitForSearchResultsSettled(page);
    test.skip(
      !(await page.getByTestId('search-inline-input').isVisible()),
      'tenant has no v2 search',
    );
  });

  test('the X has no "Remove" button under it', async ({ page }) => {
    await openLocationBox(page);
    await clearButton(page).hover();
    await expect(clearButton(page)).toBeVisible();
    await page.waitForTimeout(KEYBOARD_UI_STABILITY_MS);
    expect(await page.getByRole('tooltip').count()).toBe(0);
  });

  test('the X clears the location to blank, not to Everywhere', async ({
    page,
  }) => {
    await openLocationBox(page);
    await clearButton(page).click();
    await expect(field(page)).toHaveValue('');
    await expect(field(page)).toBeFocused();
    await field(page).press('Escape');
    await expect(openButton(page)).toHaveText('Add your location');
    await expect
      .poll(() => param(page, 'location'), { timeout: SEARCH_NAV_TIMEOUT_MS })
      .toBeNull();
    expect(param(page, 'coords')).toBeNull();
  });

  test('typing after a clear keeps the typed text and focus', async ({
    page,
  }) => {
    await openLocationBox(page);
    await clearButton(page).click();
    await field(page).pressSequentially('S');
    await expect(page.getByRole('option').nth(1)).toBeVisible();
    await expect(field(page)).toHaveValue('S');
    await expect(field(page)).toBeFocused();
  });

  test('every newly picked address changes the results', async ({ page }) => {
    await pick(page, areas!.address);
    const first = param(page, 'coords');
    expect(first).not.toBe(START.coords);

    await pick(page, areas!.city!);
    expect(param(page, 'coords')).not.toBe(first);
  });

  test('an address offers Any then the tenant miles', async ({ page }) => {
    await pick(page, areas!.address);
    await radius(page).click();
    const options = page.getByRole('option');
    await expect(options.first()).toHaveText('Any');
    await expect(options.nth(1)).toHaveText(/^\d+ mi$/);
    await expect(page.getByRole('option', { name: /^In / })).toHaveCount(0);
  });

  test('a city offers "In <city>" first and searches its outline', async ({
    page,
  }) => {
    await pick(page, areas!.city!);
    await expect(radius(page)).toHaveText(`In ${areas!.city!.typed}`);
    expect(param(page, 'region')).toBe(areas!.city!.regionId);
    await radius(page).click();
    await expect(page.getByRole('option').first()).toHaveText(
      `In ${areas!.city!.typed}`,
    );
  });

  test('a long address does not widen a phone page', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await pick(page, areas!.address);
    await waitForSearchResultsSettled(page);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  });
});
