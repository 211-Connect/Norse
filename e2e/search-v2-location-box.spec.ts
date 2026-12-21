import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant, type PointPick } from './fixtures/tenants';
import {
  expect,
  getSearchMap,
  getSearchMapBounds,
  isLocationRequired,
  isPlaceInMapView,
  isV2SearchEnabled,
  LOCALE,
  restingView,
  showMapTab,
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
const WITHIN_CITY = 'within city limits';
const PHONE_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const TACOMA = [-122.45311, 47.24314];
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
  test.skip(!isV2SearchEnabled(), 'This site runs v1 search');
  test.skip(!areas?.city, 'needs WA-style area fixtures');

  test.beforeEach(async ({ page }) => {
    await page.goto(searchUrl(), { waitUntil: 'domcontentloaded' });
    await waitForSearchResultsSettled(page);
    await expect(page.getByTestId('search-inline-input')).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
  });

  const sentence = (page: Page) => page.getByTestId('search-serving-sentence');
  const inView = (page: Page, place: number[]) =>
    expect
      .poll(() => isPlaceInMapView(page, place), {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      })
      .toBe(true);

  for (const kind of ['city', 'zip', 'county'] as const) {
    test(`4.1 a picked ${kind}: whole outline in view, no centre dot, one sentence with two links`, async ({
      page,
    }) => {
      const area = areas![kind]!;
      const answered = page.waitForResponse(
        (response) =>
          response.url().includes('/api/region-area') &&
          response.url().includes(encodeURIComponent(area.regionId)),
        { timeout: SEARCH_NAV_TIMEOUT_MS },
      );
      await pick(page, area);
      const { geometry } = await (await answered).json();
      const numbers: number[] = geometry.coordinates.flat(Infinity);
      expect(numbers.length).toBeGreaterThan(6);
      const lngs = numbers.filter((_, index) => index % 2 === 0);
      const lats = numbers.filter((_, index) => index % 2 === 1);

      await expect(getSearchMap(page)).toHaveAttribute(
        'data-search-area',
        'shown',
      );
      await inView(page, [Math.min(...lngs), Math.min(...lats)]);
      await inView(page, [Math.max(...lngs), Math.max(...lats)]);
      await expect(page.getByTestId('map-search-location')).toHaveCount(0);
      await expect(sentence(page).getByRole('button')).toHaveCount(1);
      await expect(sentence(page).getByRole('combobox')).toHaveCount(1);
      const otherLines = await sentence(page).evaluate((element) => {
        const boxes = [...element.querySelectorAll('button')].map((control) =>
          control.getBoundingClientRect(),
        );
        return boxes.filter(
          (box) => Math.abs(box.top - boxes[0].top) >= box.height / 2,
        ).length;
      });
      expect(otherLines).toBe(0);
    });
  }

  async function pickMiles(page: Page, miles: number) {
    await radius(page).click();
    await page
      .getByRole('option', { name: `${miles} mi`, exact: true })
      .click();
    await expect
      .poll(() => param(page, 'distance'), { timeout: SEARCH_NAV_TIMEOUT_MS })
      .toBe(String(miles));
  }

  async function offeredMiles(page: Page) {
    await radius(page).click();
    const texts = await page.getByRole('option').allInnerTexts();
    await page.keyboard.press('Escape');
    return texts.filter((text) => /^\d+ mi$/.test(text)).map(parseFloat);
  }

  test('4.2 an address: centre dot and a circle of the picked miles that grows', async ({
    page,
  }) => {
    await pick(page, areas!.address);
    await expect(page.getByTestId('map-search-location')).toHaveCount(1);
    const miles = await offeredMiles(page);
    const widths: number[] = [];
    for (const distance of [miles[0], miles[miles.length - 1]]) {
      await pickMiles(page, distance);
      await expect(getSearchMap(page)).toHaveAttribute(
        'data-search-radius',
        'shown',
      );
      await restingView(page);
      const [, south, , north] = await getSearchMapBounds(page);
      widths.push(north - south);
    }
    expect(widths[1]).toBeGreaterThan(widths[0]);
  });

  test('4.3 a town "within N miles" keeps the outline and adds a band', async ({
    page,
  }) => {
    await pick(page, areas!.city!);
    await pickMiles(page, (await offeredMiles(page))[0]);
    const map = getSearchMap(page);
    await expect(map).toHaveAttribute('data-search-area', 'shown');
    await expect(map).toHaveAttribute('data-search-reach', 'shown');
    await expect(map).not.toHaveAttribute('data-search-radius', 'shown');
  });

  for (const viewport of [
    { width: 1280, height: 900 },
    { width: 390, height: 844 },
  ]) {
    test.describe(`at ${viewport.width}px`, () => {
      test.use({ viewport });
      test('4.4 a town typed in the search moves the map there; undo brings the old place back', async ({
        page,
        request,
      }) => {
        const box = page.getByTestId('search-inline-input');
        const asked = page.waitForResponse(
          (response) =>
            response.url().includes('/api/v2-search') &&
            decodeURIComponent(response.url()).toLowerCase().includes('tacoma'),
          { timeout: SEARCH_NAV_TIMEOUT_MS },
        );
        await expect(async () => {
          await box.click();
          await box.fill('food in tacoma');
          await expect(box).toHaveValue('food in tacoma', {
            timeout: KEYBOARD_UI_STABILITY_MS,
          });
        }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
        await box.press('Enter');
        const own = await asked;
        const again = await (await request.get(own.url())).json();
        expect(again.location_used.region.name).toBe('Tacoma');

        await showMapTab(page);
        const line = page.getByTestId('typed-town-line');
        await expect(line).toContainText('Tacoma');
        await inView(page, TACOMA);
        const first = again.search.hits.hits[0]._source.name;
        await expect(page.getByTestId('resource-link').first()).toContainText(
          first,
        );

        await page.getByTestId('typed-town-undo').click();
        await expect(sentence(page)).toContainText(START.location, {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
        await inView(page, START.coords.split(',').map(Number));
        await expect(line).toHaveCount(0);
      });

      test('4.5 the first click selects all; X clears, Enter gives no place', async ({
        page,
      }) => {
        await showMapTab(page);
        await openButton(page).click();
        await field(page).click();
        const selected = await field(page).evaluate((input: HTMLInputElement) =>
          input.value.slice(input.selectionStart!, input.selectionEnd!),
        );
        expect(selected).toBe(START.location);
        await clearButton(page).click();
        await expect(field(page)).toHaveValue('');
        await field(page).press('Enter');
        await expect
          .poll(() => param(page, 'coords'), { timeout: SEARCH_NAV_TIMEOUT_MS })
          .toBeNull();
      });

      test('4.5 a search with no place offers "Add your location" on the map', async ({
        page,
      }) => {
        const url = new URL(searchUrl());
        url.searchParams.delete('location');
        url.searchParams.delete('coords');
        await page.goto(url.href);
        await waitForSearchResultsSettled(page);
        await showMapTab(page);
        await expect(openButton(page)).toHaveText('Add your location');
      });

      test('4.16 picking Everywhere shows it where the place shows', async ({
        page,
      }) => {
        await showMapTab(page);
        await openLocationBox(page);
        await page.getByRole('option', { name: 'Everywhere' }).click();
        await expect
          .poll(() => param(page, 'coords'), { timeout: SEARCH_NAV_TIMEOUT_MS })
          .toBeNull();
        await expect(page.getByTestId('map-location-card')).toContainText(
          /everywhere/i,
        );
      });
    });
  }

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

  test('4.1 a city offers "within city limits" first and searches its outline', async ({
    page,
  }) => {
    await pick(page, areas!.city!);
    await expect(field(page)).toBeHidden();
    await expect(radius(page)).toHaveText(WITHIN_CITY);
    expect(param(page, 'region')).toBe(areas!.city!.regionId);
    await radius(page).click();
    await expect(page.getByRole('option').first()).toHaveText(
      `${areas!.city!.typed} borders`,
    );
  });

  test('a long address does not widen a phone page', async ({ page }) => {
    await pick(page, areas!.address);
    await page.setViewportSize({ width: 390, height: 844 });
    await waitForSearchResultsSettled(page);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  });
});

test.describe('v2 location question and popup', () => {
  test.skip(!isV2SearchEnabled(), 'This site runs v1 search');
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
    await expect(change).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });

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

test.describe('v2 location box on a phone', () => {
  test.skip(!isV2SearchEnabled(), 'This site runs v1 search');
  test.use({
    viewport: { width: 390, height: 844 },
    userAgent: PHONE_USER_AGENT,
    isMobile: true,
    hasTouch: true,
  });
  test.skip(!areas?.city, 'needs WA-style area fixtures');

  test.beforeEach(async ({ page }) => {
    await page.goto(searchUrl(), { waitUntil: 'domcontentloaded' });
    await waitForSearchResultsSettled(page);
  });

  for (const allowed of [true, false]) {
    test(`4.13 Use my location, ${allowed ? 'allowed: the place is set' : 'denied: a message and the box still works'}`, async ({
      page,
      context,
    }) => {
      if (allowed) {
        await context.grantPermissions(['geolocation']);
        await context.setGeolocation({
          longitude: -122.4443,
          latitude: 47.2529,
        });
      }
      const use = page.getByRole('button', { name: /use my location/i });
      await expect(async () => {
        await page
          .getByTestId('results-view-toggle')
          .getByRole('button', { name: 'Map' })
          .click();
        await expect(use).toBeVisible({ timeout: KEYBOARD_UI_STABILITY_MS });
      }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
      await use.click();
      if (allowed) {
        await expect
          .poll(() => param(page, 'coords'), {
            timeout: SEARCH_NAV_TIMEOUT_MS,
          })
          .toMatch(/^-122\.44/);
        return;
      }
      await expect(page.locator('[data-sonner-toast]').first()).toContainText(
        /unable to retrieve your location/i,
        { timeout: SEARCH_NAV_TIMEOUT_MS },
      );
      await expect(use).toBeEnabled();
      expect(param(page, 'coords')).toBe(START.coords);
    });
  }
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
