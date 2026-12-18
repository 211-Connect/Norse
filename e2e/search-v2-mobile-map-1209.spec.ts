import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  expectWalkStateKept,
  findBareMapSpot,
  getSearchMap,
  getSearchMapView,
  LOCALE,
  test,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * Walk notes 12-09 (mobile map view): at 390 the map view shows only the map,
 * the search bar, Use my location and the List control. Skips for tenants
 * without v2.
 */

const tenant = getCurrentTenant();

const MAP_REST_MS = 2500;
const TWO_LINES_PX = 56;
const ONE_ROW_PX = 56;

const PHONE_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

function resultsUrl(): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.33,47.60');
  url.searchParams.set('distance', '10');
  return url.href;
}

async function openMapView(page: Page) {
  await page.goto(resultsUrl(), { waitUntil: 'domcontentloaded' });
  const toggle = page.getByTestId('results-view-toggle');
  test.skip(
    !(await toggle
      .waitFor({ timeout: UI_SHELL_TIMEOUT_MS })
      .then(() => true)
      .catch(() => false)),
    'tenant has no v2 search results at this width',
  );
  await expect(async () => {
    await toggle.getByRole('button', { name: 'Map' }).click();
    await expect(page.getByTestId('search-map')).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
}

async function isSeen(page: Page, selector: string): Promise<boolean> {
  return page.evaluate((query) => {
    const element = document.querySelector(query);
    if (!element) return false;
    const box = element.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
    const top = document.elementFromPoint(x, y);
    return top !== null && element.contains(top);
  }, selector);
}

test.describe('v2 mobile map view at 390px', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    userAgent: PHONE_USER_AGENT,
    isMobile: true,
    hasTouch: true,
  });

  test('shows only the map, the search bar, Use my location and List', async ({
    page,
  }) => {
    await openMapView(page);
    await expect(page.getByTestId('map-search-bar')).toBeVisible();
    await expect(
      page.getByRole('button', { name: /use my location/i }),
    ).toBeVisible();
    await expect(
      page.getByTestId('results-view-toggle').getByRole('button', {
        name: 'List',
      }),
    ).toBeVisible();
    expect(await isSeen(page, '#app-header')).toBe(false);
    expect(await isSeen(page, 'footer')).toBe(false);
    await expect(page.getByTestId('search-refine-question')).toBeHidden();
    await expect(page.getByTestId('search-inline-input')).toBeHidden();
  });

  test('the page does not scroll', async ({ page }) => {
    await openMapView(page);
    const scrolled = await page.evaluate(() => {
      window.scrollTo(0, 500);
      return {
        y: window.scrollY,
        extra: document.documentElement.scrollHeight - window.innerHeight,
      };
    });
    expect(scrolled.y).toBe(0);
    expect(scrolled.extra).toBeLessThanOrEqual(0);
  });

  test('the map fills the screen under the search bar', async ({ page }) => {
    await openMapView(page);
    const map = await page.getByTestId('search-map').boundingBox();
    expect(map?.y).toBeLessThanOrEqual(0);
    expect(map?.height).toBeGreaterThanOrEqual(844);
  });

  test('List returns to the results', async ({ page }) => {
    await openMapView(page);
    await page
      .getByTestId('results-view-toggle')
      .getByRole('button', { name: 'List' })
      .click();
    await expect(page.getByTestId('resource-link').first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(page.locator('#app-header')).toBeVisible();
  });

  const pinPoints = (page: Page) => getSearchMap(page).getByTestId('map-point');
  const popup = (page: Page) => page.getByTestId('pin-card');
  const view = (page: Page) => getSearchMapView(page);
  const toList = (page: Page) =>
    page
      .getByTestId('results-view-toggle')
      .getByRole('button', { name: 'List' })
      .click();
  const toMap = (page: Page) =>
    page
      .getByTestId('results-view-toggle')
      .getByRole('button', { name: 'Map' })
      .click();

  async function tapPin(page: Page, selector: Locator) {
    await page.waitForTimeout(MAP_REST_MS);
    const count = await selector.count();
    for (let index = 0; index < count; index++) {
      const box = await selector.nth(index).boundingBox();
      if (!box) continue;
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      const isOnCanvas = await page.evaluate(
        ([atX, atY]) =>
          document.elementFromPoint(atX, atY)?.tagName === 'CANVAS',
        [x, y],
      );
      if (!isOnCanvas) continue;
      await page.touchscreen.tap(x, y);
      return;
    }
    throw new Error('No pin on screen');
  }

  test('11.1 the map view and the list place are both kept across List and Map', async ({
    page,
  }) => {
    await openMapView(page);
    await page.waitForTimeout(MAP_REST_MS);
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.waitForTimeout(MAP_REST_MS);
    const moved = await view(page);
    await toList(page);
    const card = page.getByTestId('result-rank').nth(8);
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(MAP_REST_MS);
    const place = (await card.boundingBox())!.y;
    await toMap(page);
    await page.waitForTimeout(MAP_REST_MS);
    expect(await view(page)).toBe(moved);
    await toList(page);
    await expect(card).toBeAttached();
    await page.waitForTimeout(MAP_REST_MS);
    test.fail(
      true,
      'Known failure 11.1: List, Map, List moves the list place down the page',
    );
    expect(Math.abs((await card.boundingBox())!.y - place)).toBeLessThan(5);
  });

  test('11.2 a tapped pin shows one popup with number, name, text and See more; tap off closes it', async ({
    page,
  }) => {
    await openMapView(page);
    await tapPin(page, pinPoints(page));
    await expect(popup(page)).toHaveCount(1);
    await expect(popup(page).getByTestId('pin-card-rank')).toHaveText(/\d/);
    const text = popup(page).getByTestId('pin-card-description');
    await expect(text).toBeVisible();
    await expect(text).not.toBeEmpty();
    await expect(
      popup(page).getByRole('link').or(popup(page).getByRole('button')),
    ).toHaveCount(1);
    const spot = await findBareMapSpot(page);
    await page.touchscreen.tap(spot.x, spot.y);
    await expect(popup(page)).toHaveCount(0);
    await expect(getSearchMap(page)).not.toHaveAttribute(
      'data-linked-place',
      /.+/,
    );
  });

  test('11.3 a pin with several services steps through all and the popup does not jump', async ({
    page,
  }) => {
    await openMapView(page);
    await tapPin(
      page,
      getSearchMap(page).locator(
        '[data-testid="map-point"]:not([data-resources="1"])',
      ),
    );
    const label = page.getByTestId('pin-pager-label');
    await expect(label).toBeVisible();
    const total = Number((await label.innerText()).match(/(\d+)\D*$/)![1]);
    expect(total).toBeGreaterThan(1);
    await page.waitForTimeout(MAP_REST_MS);
    const next = page.getByTestId('pin-pager-next');
    const start = (await next.boundingBox())!;
    const seen = new Set<string>();
    for (let step = 0; step < total; step++) {
      seen.add(await popup(page).getByTestId('pin-card-rank').innerText());
      await next.tap();
      const now = (await next.boundingBox())!;
      expect(Math.abs(now.x - start.x)).toBeLessThan(2);
    }
    expect(seen.size).toBe(total);
  });

  test('11.4 See more then Back returns to the same map place and zoom', async ({
    page,
  }) => {
    await openMapView(page);
    await page.waitForTimeout(MAP_REST_MS);
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.waitForTimeout(MAP_REST_MS);
    await tapPin(page, pinPoints(page));
    await page.waitForTimeout(MAP_REST_MS);
    const before = await view(page);
    await popup(page)
      .getByRole('link')
      .or(popup(page).getByRole('button'))
      .tap();
    await expect(page).toHaveURL(/\/search\/[0-9a-f-]{36}/, {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await page.goBack();
    await expect(getSearchMap(page)).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await page.waitForTimeout(MAP_REST_MS);
    expect(await view(page)).toBe(before);
  });

  test('11.5 scrolling keeps the search bar on top, a one-row question under it, and the header', async ({
    page,
  }) => {
    await openMapView(page);
    await toList(page);
    const header = page.locator('#app-header');
    const bar = page.getByTestId('search-sticky-bar');
    const question = page.getByTestId('refine-toggle').first();
    for (const delta of [200, 200, 1500, 3000, -400]) {
      await page.evaluate((by) => window.scrollBy(0, by), delta);
      await expect(bar).toBeInViewport();
      await expect(question).toBeInViewport();
      await expect
        .poll(async () => (await question.boundingBox())!.height)
        .toBeLessThan(ONE_ROW_PX);
      await expect
        .poll(async () => {
          const top = (await bar.boundingBox())!;
          return (await question.boundingBox())!.y - (top.y + top.height);
        })
        .toBeGreaterThanOrEqual(-1);
    }
    test.fail(
      true,
      'Known failure 11.5: the phone header scrolls away (PHONE_LOGO_BAR_STAYS is false); rule d2612-b8b4 says it shrinks and stays',
    );
    await expect(header).toBeInViewport();
  });

  test('11.7 the location row is one line on Map and in the search box, and not on List', async ({
    page,
  }) => {
    await openMapView(page);
    const card = page.getByTestId('map-location-card');
    await expect(card).toBeVisible();
    expect((await card.boundingBox())!.height).toBeLessThan(TWO_LINES_PX);
    await toList(page);
    await expect(
      page.getByTestId('search-serving-sentence').filter({ visible: true }),
    ).toHaveCount(0);
    await page.getByTestId('search-inline-input').click();
    await expect(
      page.getByTestId('search-serving-sentence').filter({ visible: true }),
    ).toHaveCount(1);
  });

  test('shared end: from the map, the state is kept across List, reload, Back, Forward, a new browser and Map', async ({
    page,
  }) => {
    await openMapView(page);
    const place = await page.getByTestId('map-location-card').innerText();
    await toList(page);
    await expectWalkStateKept(page);
    await toMap(page);
    await expect(page.getByTestId('map-location-card')).toHaveText(place, {
      useInnerText: true,
    });
  });

  test('the search bar opens the list with the search box focused', async ({
    page,
  }) => {
    await openMapView(page);
    await page.getByTestId('map-search-bar').click();
    await expect(page.getByTestId('search-inline-input')).toBeFocused();
  });
});

test.describe('v2 results at 1280px', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('keeps the header, the list and the map', async ({ page }) => {
    await page.goto(resultsUrl(), { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('resource-link').first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(page.locator('#app-header')).toBeVisible();
    await expect(page.getByTestId('search-map')).toBeVisible();
    await expect(page.getByTestId('map-search-bar')).toHaveCount(0);
  });
});
