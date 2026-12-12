import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  getSearchMap,
  LOCALE,
  test,
  waitForMapPinsLoaded,
  waitForSearchResultsSettled,
} from './helpers';
import { UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * A pin click on a result the list has not loaded yet loads the list through it,
 * without paging, and scrolls to its card.
 */

const tenant = getCurrentTenant();
const VIEWPORTS = [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
];
const PAGE_SIZE = 25;
const TARGET_PAGE = 3;
const MIN_PIN_SPACING_PX = 14;
const MAP_EDGE_PX = 60;
const PERSON = [-122.3599, 47.6405];

type Pin = {
  id: string;
  service_at_location_id?: string | null;
  lat: number;
  lng: number;
};

function searchUrl(): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', 'food');
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', '2453 1st Ave W');
  url.searchParams.set('coords', PERSON.join());
  return url.href;
}

const cards = (page: Page) => page.locator('[data-search-result] [id]');
const picked = (page: Page) => page.locator('[data-map-link="picked"]');
const cardIds = (page: Page) =>
  cards(page).evaluateAll((found) => found.map((card) => card.id));
const isPhone = (page: Page) => page.viewportSize()!.width < 768;

async function showMap(page: Page) {
  if (isPhone(page)) {
    const toggle = page.getByTestId('results-view-toggle');
    await expect(async () => {
      await toggle.getByRole('button', { name: 'Map' }).click();
      await expect(getSearchMap(page)).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
  }
  if (!isPhone(page)) await waitForMapPinsLoaded(page);
  await expect(
    getSearchMap(page).getByTestId('map-point').first(),
  ).toBeAttached({ timeout: UI_SHELL_TIMEOUT_MS });
  await expect(getSearchMap(page)).toHaveAttribute('data-map-bounds', /,/, {
    timeout: UI_SHELL_TIMEOUT_MS,
  });
  await page.waitForTimeout(1500);
}

async function openResults(page: Page) {
  await page.goto(searchUrl(), { waitUntil: 'domcontentloaded' });
  await waitForSearchResultsSettled(page);
  const loaded = await cardIds(page);
  await showMap(page);
  return loaded;
}

function trackPageRequests(page: Page) {
  const asked: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    const number = url.searchParams.get('page');
    if (url.pathname.endsWith('/api/v2-search') && number) asked.push(number);
  });
  return asked;
}

async function openResultsWithTarget(page: Page) {
  const loaded = await openResults(page);
  const url = new URL('/api/v2-search', baseURL);
  url.search = new URL(searchUrl()).search;
  url.searchParams.set('limit', String(PAGE_SIZE));
  url.searchParams.set('locale', 'en');
  url.searchParams.set('include_pins', 'true');
  url.searchParams.set('page', String(TARGET_PAGE));
  const body = await (await page.request.get(url.href)).json();
  const hitIds: string[] = body.search.hits.hits.map(
    (hit: { _id: string }) => hit._id,
  );
  return { loaded, hitIds, pins: body.pins as Pin[] };
}

const mercatorY = (lat: number) =>
  Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

async function placeOfTarget(page: Page, hitIds: string[], pins: Pin[]) {
  const map = getSearchMap(page);
  const [west, south, east, north] = (await map.getAttribute(
    'data-map-bounds',
  ))!
    .split(',')
    .map(Number);
  const box = (await map.locator('canvas').first().boundingBox())!;
  const project = ({ lat, lng }: Pin) => ({
    x: box.x + ((lng - west) / (east - west)) * box.width,
    y:
      box.y +
      ((mercatorY(north) - mercatorY(lat)) /
        (mercatorY(north) - mercatorY(south))) *
        box.height,
  });
  const spacing = (pin: Pin) => {
    const at = project(pin);
    return Math.min(
      ...pins
        .filter((other) => other.lat !== pin.lat || other.lng !== pin.lng)
        .map((other) => {
          const point = project(other);
          return Math.hypot(point.x - at.x, point.y - at.y);
        }),
    );
  };
  const clickable = pins
    .filter((pin) => hitIds.includes(pin.id))
    .filter((pin) => {
      const { x, y } = project(pin);
      return (
        x > box.x + MAP_EDGE_PX &&
        x < box.x + box.width - MAP_EDGE_PX &&
        y > box.y + MAP_EDGE_PX &&
        y < box.y + box.height - MAP_EDGE_PX &&
        pins.filter((o) => o.lat === pin.lat && o.lng === pin.lng).length === 1
      );
    })
    .sort((a, b) => spacing(b) - spacing(a));
  expect(clickable.length).toBeGreaterThan(0);
  expect(spacing(clickable[0])).toBeGreaterThan(MIN_PIN_SPACING_PX);
  const [chosen] = clickable;
  return {
    id: chosen.id,
    pageId: chosen.service_at_location_id ?? chosen.id,
    ...project(chosen),
  };
}

async function expectBelowStickyBar(page: Page) {
  await expect(picked(page)).toBeInViewport();
  const gap = await picked(page).evaluate((card) => {
    const bar = document.querySelector('[data-testid="results-bar"]');
    return bar
      ? card.getBoundingClientRect().top - bar.getBoundingClientRect().bottom
      : 0;
  });
  expect(gap).toBeGreaterThanOrEqual(0);
}

for (const viewport of VIEWPORTS) {
  test.describe(`v2 pin click past the loaded results at ${viewport.width}px`, () => {
    test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
    test.use({ viewport });

    test('loads the list through the result and scrolls to it, without paging', async ({
      page,
    }) => {
      const asked = trackPageRequests(page);
      const { loaded, hitIds, pins } = await openResultsWithTarget(page);
      const target = await placeOfTarget(page, hitIds, pins);
      expect(loaded).not.toContain(target.id);

      await page.mouse.click(target.x, target.y);

      await expect(picked(page)).toHaveAttribute('id', target.id, {
        timeout: UI_SHELL_TIMEOUT_MS,
      });
      expect(new URL(page.url()).searchParams.has('page')).toBe(false);
      const after = await cardIds(page);
      expect(after.slice(0, loaded.length)).toEqual(loaded);
      await page.waitForTimeout(1500);
      await expectBelowStickyBar(page);
      expect(asked.slice(0, 2)).toEqual(['2', '3']);
      expect(new Set(asked).size).toBe(asked.length);

      const before = asked.filter((number) => Number(number) <= TARGET_PAGE);
      await showMap(page);
      const again = await placeOfTarget(page, hitIds, pins);
      await page.mouse.click(again.x, again.y);
      await page.waitForTimeout(1500);
      await expect(picked(page)).toHaveAttribute('id', again.id);
      await expectBelowStickyBar(page);
      expect(asked.filter((number) => Number(number) <= TARGET_PAGE)).toEqual(
        before,
      );
    });

    test('opens the service page when a page on the way fails', async ({
      page,
    }) => {
      await page.route(/\/api\/v2-search.*[?&]page=2(&|$)/, (route) =>
        route.fulfill({ status: 500, body: '{}' }),
      );
      const { hitIds, pins } = await openResultsWithTarget(page);
      const target = await placeOfTarget(page, hitIds, pins);

      await page.mouse.click(target.x, target.y);

      await expect(page).toHaveURL(new RegExp(`/search/${target.pageId}`), {
        timeout: UI_SHELL_TIMEOUT_MS,
      });
    });
  });
}

test.describe('a tap on a pin with several names at 390px', () => {
  test.use({ viewport: VIEWPORTS[1], hasTouch: true });

  test('keeps the name list open', async ({ page }) => {
    await page.goto(searchUrl(), { waitUntil: 'domcontentloaded' });
    await waitForSearchResultsSettled(page);
    const map = getSearchMap(page);
    await expect(async () => {
      await page
        .getByTestId('results-view-toggle')
        .getByRole('button', { name: 'Map' })
        .tap();
      await expect(map).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
    await expect(map).toHaveAttribute('data-map-bounds', /,/, {
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await page.waitForTimeout(1500);
    await map.scrollIntoViewIfNeeded();
    const spot = await map.evaluate(
      (element, { spacing, edge }) => {
        const frame = element.getBoundingClientRect();
        const pins = [
          ...element.querySelectorAll('[data-testid="map-point"]'),
        ].map((pin) => {
          const box = pin.getBoundingClientRect();
          return {
            names: pin.getAttribute('aria-label')!.split('\n').length,
            x: box.x + box.width / 2,
            y: box.y + box.height / 2,
          };
        });
        return pins.find(
          (pin) =>
            pin.names > 1 &&
            pin.x > frame.left + edge &&
            pin.x < frame.right - edge &&
            pin.y > frame.top + edge &&
            pin.y < Math.min(frame.bottom, window.innerHeight) - edge &&
            pins.every(
              (other) =>
                other === pin ||
                Math.hypot(other.x - pin.x, other.y - pin.y) > spacing,
            ),
        );
      },
      { spacing: MIN_PIN_SPACING_PX, edge: MAP_EDGE_PX },
    );
    expect(spot, 'a pin with several names on the first map view').toBeTruthy();

    await page.touchscreen.tap(spot!.x, spot!.y);
    await page.waitForTimeout(1500);

    await expect(map.locator('.maplibregl-popup button')).toHaveCount(
      spot!.names,
    );
  });
});
