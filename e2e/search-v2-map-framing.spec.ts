import type { Page } from '@playwright/test';

import {
  FRAME_RESULT_COUNT,
  getPersonExtent,
} from '../src/app/(app)/shared/components/map/map-shared';
import { baseURL } from '../playwright.config';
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
 * The v2 results map frames the person and their top results once per search,
 * offers Recenter after the person moves it, and lands a picked pin's card below
 * the sticky bar.
 */

const PERSON: [number, number] = [-122.3598, 47.6395];
const VIEWPORTS = [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
];

function searchUrl(params: Record<string, string>): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', 'food');
  url.searchParams.set('query_type', 'text');
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.href;
}

const LOCATED = { location: '2453 1st Ave W', coords: PERSON.join() };

async function openMap(page: Page, params: Record<string, string>) {
  await page.goto(searchUrl(params), { waitUntil: 'domcontentloaded' });
  if (page.viewportSize()!.width >= 768) return;
  const toggle = page.getByTestId('results-view-toggle');
  await expect(toggle).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  await expect(async () => {
    await toggle.getByRole('button', { name: 'Map' }).click();
    await expect(getSearchMap(page)).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
}

async function settledMap(page: Page) {
  if (page.viewportSize()!.width >= 768) {
    await waitForSearchResultsSettled(page);
    await waitForMapPinsLoaded(page);
  }
  await expect(getSearchMap(page)).toHaveAttribute('data-map-bounds', /,/, {
    timeout: UI_SHELL_TIMEOUT_MS,
  });
  await page.waitForTimeout(1500);
}

async function topResultPlaces(page: Page) {
  const cards = page.locator('[data-search-result] [id]:visible');
  const places: [number, number][] = [];
  for (let index = 0; index < FRAME_RESULT_COUNT; index++) {
    await cards.nth(index).hover();
    await page.waitForTimeout(150);
    const place = await getSearchMap(page).getAttribute('data-linked-place');
    if (place) places.push(place.split(',').map(Number) as [number, number]);
  }
  return places;
}

const boundsOf = async (page: Page) =>
  (await getSearchMap(page).getAttribute('data-map-bounds'))!
    .split(',')
    .map(Number);

const expectSameBounds = (actual: number[], expected: number[]) => {
  const width = expected[2] - expected[0];
  const height = expected[3] - expected[1];
  actual.forEach((value, index) => {
    expect(Math.abs(value - expected[index])).toBeLessThan(
      (index % 2 ? height : width) * 0.01,
    );
  });
};

/** Records every camera a reader could see, from before the page's first script. */
async function recordCamera(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as any).__cameras = seen;
    setInterval(() => {
      const map = document.querySelector<HTMLElement>(
        '[data-testid="search-map"]',
      );
      if (!map || map.classList.contains('invisible')) return;
      const { mapCenter, mapZoom } = map.dataset;
      if (!mapCenter) return;
      const camera = `${mapCenter}|${Number(mapZoom).toFixed(2)}`;
      if (seen[seen.length - 1] !== camera) seen.push(camera);
    }, 30);
  });
}

for (const viewport of VIEWPORTS) {
  test.describe(`v2 map framing at ${viewport.width}px`, () => {
    test.use({ viewport });

    const views: [string, Record<string, string>][] = [
      ['with a location', LOCATED],
      ['without a location', {}],
    ];
    for (const [name, params] of views) {
      test(`the first load ${name} shows one frame`, async ({ page }) => {
        await recordCamera(page);
        await openMap(page, params);
        await page.waitForTimeout(8000);

        const cameras = await page.evaluate(
          () => (window as any).__cameras as string[],
        );
        expect(cameras).toHaveLength(1);
      });
    }

    test('a located search frames the person and the near results', async ({
      page,
    }) => {
      await openMap(page, LOCATED);
      await settledMap(page);
      const [west, south, east, north] = await boundsOf(page);

      expect(PERSON[0]).toBeGreaterThan(west);
      expect(PERSON[0]).toBeLessThan(east);
      expect(PERSON[1]).toBeGreaterThan(south);
      expect(PERSON[1]).toBeLessThan(north);
      expect(Math.abs((west + east) / 2 - PERSON[0])).toBeLessThan(
        (east - west) * 0.15,
      );
    });

    test('Recenter shows after a drag and returns to the frame', async ({
      page,
    }) => {
      await openMap(page, LOCATED);
      await settledMap(page);
      const frame = await boundsOf(page);
      const recenter = page.getByTestId('map-recenter');
      await expect(recenter).toBeHidden();

      const box = (await getSearchMap(page).boundingBox())!;
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 100, y + 60, { steps: 8 });
      await page.mouse.up();
      await expect(recenter).toBeVisible();

      await recenter.click();
      await expect(recenter).toBeHidden();
      await page.waitForTimeout(1500);
      expectSameBounds(await boundsOf(page), frame);
    });
  });
}

test.describe('v2 map card links', () => {
  test.use({ viewport: VIEWPORTS[0] });

  test('the frame holds the top results that are not outliers', async ({
    page,
  }) => {
    await openMap(page, LOCATED);
    await settledMap(page);
    const [west, south, east, north] = await boundsOf(page);
    const places = await topResultPlaces(page);
    expect(places.length).toBeGreaterThan(5);
    const [[minLng, minLat], [maxLng, maxLat]] = getPersonExtent(
      PERSON,
      places,
    )!;

    for (const [lng, lat] of places) {
      const isKept =
        lng >= minLng && lng <= maxLng && lat >= minLat && lat <= maxLat;
      if (!isKept) continue;
      expect(lng).toBeGreaterThanOrEqual(west);
      expect(lng).toBeLessThanOrEqual(east);
      expect(lat).toBeGreaterThanOrEqual(south);
      expect(lat).toBeLessThanOrEqual(north);
    }
  });

  test('hovering cards never offers Recenter', async ({ page }) => {
    await openMap(page, LOCATED);
    await settledMap(page);
    const cards = page.locator('[data-search-result] [id]:visible');

    for (let index = 0; index < 8; index++) {
      await cards.nth(index).hover();
      await page.waitForTimeout(900);
      await expect(page.getByTestId('map-recenter')).toBeHidden();
    }
  });

  test('a pin click lands its card below the sticky bar', async ({ page }) => {
    await openMap(page, LOCATED);
    await settledMap(page);
    const markers = getSearchMap(page).getByTestId('map-point');
    const total = await markers.count();
    expect(total).toBeGreaterThan(3);

    for (const index of [total - 1, Math.floor(total / 2)]) {
      await markers.nth(index).evaluate((element: HTMLElement) => {
        element.click();
      });
      await page.waitForTimeout(1500);
      const gap = await page.evaluate(() => {
        const list = document.getElementById('search-container')!;
        const card = document.querySelector<HTMLElement>(
          '[data-map-link="picked"]',
        );
        const bar = list.querySelector<HTMLElement>(
          '[data-testid="results-bar"]',
        );
        if (!card || !bar) return null;
        return (
          card.getBoundingClientRect().top - bar.getBoundingClientRect().bottom
        );
      });
      expect(gap).not.toBeNull();
      expect(gap!).toBeGreaterThanOrEqual(0);
    }
  });
});
