import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant, type PointPick } from './fixtures/tenants';
import {
  expect,
  getSearchMap,
  isLocationRequired,
  siteDefaultRadius,
  LOCALE,
  test,
  waitForSearchResultsSettled,
} from './helpers';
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
    if (!(await field(page).isVisible())) {
      if (!(await openButton(page).isVisible()))
        await page.getByTestId('search-inline-input').click(quick);
      await openButton(page).click(quick);
    }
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

  for (const width of [390, 1280]) {
    for (const [how, leave] of [
      ['Escape', (page: Page) => page.keyboard.press('Escape')],
      ['a click elsewhere', (page: Page) => page.mouse.click(5, 600)],
    ] as const) {
      test(`${how} over a half typed town keeps the last picked one at ${width}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await openLocationBox(page);
        const picked = await field(page).inputValue();
        await field(page).pressSequentially('Taco');
        await expect(field(page)).toHaveValue('Taco');
        await leave(page);
        await expect(field(page)).toBeHidden();
        await openLocationBox(page);
        await expect(field(page)).toHaveValue(picked);
        expect(param(page, 'location')).toBe(START.location);
      });
    }
  }

  test('Escape after an unknown place keeps the last picked one', async ({
    page,
  }) => {
    await openLocationBox(page);
    const picked = await field(page).inputValue();
    await field(page).pressSequentially('Xqzvbk');
    await expect(
      page.getByRole('option', { name: 'Everywhere' }),
    ).toBeVisible();
    await field(page).press('Enter');
    await expect(
      page.getByText('could not find', { exact: false }),
    ).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await field(page).press('Escape');
    await expect(field(page)).toBeHidden();
    await openLocationBox(page);
    await expect(field(page)).toHaveValue(picked);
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
    await expect(page.getByRole('option', { name: / borders$/ })).toHaveCount(
      0,
    );
  });

  // A person who picks a street address wants to see how far the search reaches.
  test('an address starts at the radius of the site', async ({ page }) => {
    const miles = siteDefaultRadius();
    await pick(page, areas!.address);
    await expect(radius(page)).toContainText(
      miles === 0 ? 'Add a radius' : `${miles} mile`,
    );
  });

  // A person who picked a town wants to search inside its outline.
  test('a city offers "<city> borders" first and searches its outline', async ({
    page,
  }) => {
    await pick(page, areas!.city!);
    await expect(radius(page)).toHaveText('+ Add a radius');
    expect(param(page, 'region')).toBe(areas!.city!.regionId);
    await radius(page).click();
    await expect(page.getByRole('option').first()).toHaveText(
      `${areas!.city!.typed} borders`,
    );
  });

  // A person on a phone who picks a long street address can still use the page without sideways scroll.
  test('a long address does not widen a phone page', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await pick(page, areas!.address);
    await waitForSearchResultsSettled(page);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  });
});

test.describe('v2 location question and popup', () => {
  test.skip(!areas?.city, 'needs WA-style area fixtures');

  function urlOf(path: 'search' | 'find', params: Record<string, string>) {
    const url = new URL(searchUrl());
    url.pathname = url.pathname.replace(/search$/, path);
    url.search = new URLSearchParams(params).toString();
    return url.href;
  }

  test('the results question suggests places and takes a pick', async ({
    page,
  }) => {
    await page.goto(
      urlOf('search', { query: tenant.broadQuery, query_type: 'text' }),
    );
    const question = page.getByTestId('results-place-step');
    const shown = await question
      .waitFor({ timeout: UI_SHELL_TIMEOUT_MS })
      .then(() => true)
      .catch(() => false);
    test.skip(!shown, 'tenant does not require a location');

    const { typed, suggestion } = areas!.city!;
    const input = question.getByRole('combobox');
    await page.waitForTimeout(KEYBOARD_UI_STABILITY_MS);
    await input.click();
    await input.pressSequentially(typed, { delay: 100 });
    await expect(
      page.getByRole('option', { name: suggestion, exact: true }),
    ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(
      page.getByRole('option', { name: 'Everywhere', exact: true }),
    ).toHaveCount(0);
    await page.getByRole('option', { name: suggestion, exact: true }).click();
    await expect
      .poll(() => param(page, 'location'), { timeout: SEARCH_NAV_TIMEOUT_MS })
      .toBe(suggestion);
    expect(param(page, 'coords')).not.toBeNull();
  });

  test('Everywhere in the search popup searches at once', async ({ page }) => {
    await page.goto(
      urlOf('find', { location: START.location, coords: START.coords }),
    );
    const change = page.getByTestId('landing-location-change');
    const shown = await change
      .waitFor({ timeout: UI_SHELL_TIMEOUT_MS })
      .then(() => true)
      .catch(() => false);
    test.skip(!shown, 'tenant has no v2 search');

    await page.getByTestId('landing-input').fill(tenant.broadQuery);
    await change.click();
    const input = page.getByTestId('landing-location').getByRole('combobox');
    await expect(input).toBeFocused();
    await input.press('ControlOrMeta+a');
    await input.press('Backspace');
    const everywhere = page.getByRole('option', {
      name: 'Everywhere',
      exact: true,
    });
    await expect(input).toHaveValue('');
    const offered = await everywhere
      .waitFor({ timeout: KEYBOARD_UI_STABILITY_MS * 4 })
      .then(() => true)
      .catch(() => false);
    test.skip(!offered, 'tenant requires a location');

    await everywhere.click();
    await expect
      .poll(() => param(page, 'query'), { timeout: SEARCH_NAV_TIMEOUT_MS })
      .toBe(tenant.broadQuery);
    expect(param(page, 'location')).toBeNull();
    await waitForSearchResultsSettled(page);
    await expect(page.getByTestId('landing-popup')).toHaveCount(0);
  });
});

const BUBBLE_SPOT_GAP_PX = 60;
const DESKTOP = { width: 1280, height: 800 };

test.describe('v2 location bubble on the map', () => {
  test.skip(!areas?.city, 'needs WA-style area fixtures');
  test.use({ viewport: DESKTOP });

  test('4.11 a click on the page beside the map closes the bubble', async ({
    page,
  }) => {
    await page.goto(searchUrl(), { waitUntil: 'domcontentloaded' });
    await waitForSearchResultsSettled(page);
    const map = getSearchMap(page);
    await expect(map).toHaveAttribute('data-map-bounds', /,/, {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    const bubble = page.getByTestId('location-bubble');
    await expect(async () => {
      const spot = await map.evaluate((element, gap) => {
        const box = element.getBoundingClientRect();
        const points = [
          ...element.querySelectorAll('[data-testid="map-point"]'),
        ].map((point) => point.getBoundingClientRect());
        for (let row = 0.8; row > 0.25; row -= 0.1) {
          for (let column = 0.2; column < 0.8; column += 0.1) {
            const x = box.x + box.width * column;
            const y = box.y + box.height * row;
            const free = points.every(
              (point) => Math.hypot(point.x - x, point.y - y) > gap,
            );
            if (free && document.elementFromPoint(x, y)?.tagName === 'CANVAS')
              return { x, y };
          }
        }
        return null;
      }, BUBBLE_SPOT_GAP_PX);
      expect(spot, 'a bare map spot').not.toBeNull();
      await page.mouse.click(spot!.x, spot!.y);
      await expect(bubble).toHaveCount(1, {
        timeout: KEYBOARD_UI_STABILITY_MS * 4,
      });
    }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });

    const outside = await map.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const interactive =
        'a, button, input, select, textarea, [role], li, article, [tabindex]';
      for (let y = box.top + 20; y < box.bottom - 20; y += 20) {
        for (let x = box.left - 4; x > 4; x -= 8) {
          const hit = document.elementFromPoint(x, y);
          if (hit && !element.contains(hit) && !hit.closest(interactive))
            return { x, y };
        }
      }
      return null;
    });
    expect(outside, 'a bare page spot beside the map').not.toBeNull();
    await page.mouse.click(outside!.x, outside!.y);
    await expect(bubble).toHaveCount(0);
  });
});

const PHONE_MAX_WIDTH = 768;

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test.describe(`v2 location box on an area page at ${viewport.width}px`, () => {
    test.skip(!areas?.city, 'needs WA-style area fixtures');
    test.use({ viewport });

    test('Everywhere is offered, clickable and searches without a place; a site that requires a place offers none', async ({
      page,
    }) => {
      const url = new URL(searchUrl());
      url.searchParams.set('region', areas!.city!.regionId);
      await page.goto(url.href, { waitUntil: 'domcontentloaded' });
      await waitForSearchResultsSettled(page);
      test.skip(
        !(await page.getByTestId('search-inline-input').isVisible()),
        'tenant has no v2 search',
      );

      if (viewport.width < PHONE_MAX_WIDTH) {
        await expect(async () => {
          await page
            .getByTestId('results-view-toggle')
            .getByRole('button', { name: 'Map' })
            .click({ timeout: KEYBOARD_UI_STABILITY_MS });
          await expect(openButton(page)).toBeVisible({
            timeout: KEYBOARD_UI_STABILITY_MS * 4,
          });
        }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
      }
      await openLocationBox(page);
      const everywhere = page.getByRole('option', {
        name: 'Everywhere',
        exact: true,
      });
      if (isLocationRequired()) {
        await expect(page.getByRole('option').first()).toBeVisible({
          timeout: UI_SHELL_TIMEOUT_MS,
        });
        await expect(everywhere).toHaveCount(0);
        return;
      }

      await expect(everywhere).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
      await everywhere.click();
      await expect
        .poll(() => param(page, 'location'), {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        })
        .toBeNull();
      expect(param(page, 'coords')).toBeNull();
      expect(param(page, 'region')).toBeNull();
      await expect(openButton(page)).toHaveText('Add your location');
      if (viewport.width < PHONE_MAX_WIDTH) {
        await page
          .getByTestId('results-view-toggle')
          .getByRole('button', { name: 'List' })
          .click();
      }
      await waitForSearchResultsSettled(page);
      await expect(page.locator('[data-search-result]').first()).toBeVisible();
    });
  });
}
