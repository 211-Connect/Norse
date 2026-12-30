import type { Locator, Page } from '@playwright/test';

import { paddingForControls } from '../src/app/(app)/shared/components/map/maplibre/control-padding';
import { FIRST_FRAME_WAIT_MS } from '../src/app/(app)/shared/components/map/maplibre/first-frame-wait';
import {
  FRAME_RESULT_COUNT,
  getBoundsFromServiceArea,
  getPersonExtent,
  toPlaceKey,
} from '../src/app/(app)/shared/components/map/map-shared';
import type { SearchPin } from '../src/app/(app)/features/search/utils/map-pins';
import { baseURL } from '../playwright.config';
import {
  expect,
  getSearchMap,
  getSearchMapNumber,
  hasWashingtonV2Data,
  isLocationRequired,
  openTextSearch,
  SEATTLE,
  LOCALE,
  test,
  waitForMapPinsLoaded,
  waitForSearchResultsSettled,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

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

const DOWNTOWN: [number, number] = [-122.3321, 47.6062];
const CLOSE_RESULTS = {
  query: 'library',
  location: 'Downtown Seattle',
  coords: DOWNTOWN.join(),
};
const LOCATED = { location: '2453 1st Ave W', coords: PERSON.join() };

async function openMap(page: Page, params: Record<string, string>) {
  await page.goto(searchUrl(params), { waitUntil: 'domcontentloaded' });
  if (page.viewportSize()!.width >= 768) return;
  const toggle = page.getByTestId('results-view-toggle');
  await expect(toggle).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  await expect(async () => {
    const button = toggle.getByRole('button', { name: 'Map' });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true', {
      timeout: 3000,
    });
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

/** Records every marker placement a reader could see, from before the page's first script. */
async function recordFrames(page: Page) {
  await page.addInitScript(() => {
    const JITTER = 8;
    const seen: number[][] = [];
    (window as any).__frames = seen;
    const record = () => {
      requestAnimationFrame(record);
      const map = document.querySelector<HTMLElement>(
        '[data-testid="search-map"]',
      );
      if (!map || getComputedStyle(map).visibility === 'hidden') return;
      const box = map.getBoundingClientRect();
      if (!box.width) return;
      const places = [...map.querySelectorAll('.custom-marker')]
        .slice(0, 3)
        .flatMap((marker) => {
          const { x, y } = marker.getBoundingClientRect();
          return [Math.round(x - box.x), Math.round(y - box.y)];
        });
      const last = seen[seen.length - 1];
      const moved =
        !last ||
        last.length !== places.length ||
        last.some((value, index) => Math.abs(value - places[index]) > JITTER);
      if (moved) seen.push(places);
    };
    requestAnimationFrame(record);
  });
}

const framesOf = (page: Page) =>
  page.evaluate(() => (window as any).__frames as number[][]);

const STREET_ZOOM = 15;

type Place = [number, number];
type Extent = [Place, Place];

const mercatorY = (lat: number) =>
  Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

function pixelIn(
  bounds: number[],
  size: { width: number; height: number },
  [lng, lat]: Place,
) {
  const [west, south, east, north] = bounds;
  return {
    x: ((lng - west) / (east - west)) * size.width,
    y:
      ((mercatorY(north) - mercatorY(lat)) /
        (mercatorY(north) - mercatorY(south))) *
      size.height,
  };
}

async function overlaysOver(page: Page) {
  return getSearchMap(page).evaluate((map) => {
    const box = map.getBoundingClientRect();
    const rect = (element: Element) => {
      const { top, bottom, left, right } = element.getBoundingClientRect();
      return { top, bottom, left, right };
    };
    return {
      map: {
        top: box.top,
        bottom: box.bottom,
        left: box.left,
        right: box.right,
      },
      controls: [
        ...map.querySelectorAll('[data-map-control], .maplibregl-ctrl-attrib'),
      ].map(rect),
    };
  });
}

/** What one zoom step in, around the map centre, does to a framed extent. */
async function oneStepIn(page: Page, extent: Extent) {
  const bounds = await boundsOf(page);
  const zoom = Number(await getSearchMap(page).getAttribute('data-map-zoom'));
  const { map, controls } = await overlaysOver(page);
  const size = { width: map.right - map.left, height: map.bottom - map.top };
  const clear = paddingForControls(map, controls, 0);
  const free = {
    left: clear.left ?? 0,
    right: size.width - (clear.right ?? 0),
    top: clear.top ?? 0,
    bottom: size.height - (clear.bottom ?? 0),
  };
  const [[west, south], [east, north]] = extent;
  const corners: Place[] = [
    [west, south],
    [west, north],
    [east, south],
    [east, north],
  ];
  const outside = corners.filter((corner) => {
    const at = pixelIn(bounds, size, corner);
    const x = size.width / 2 + (at.x - size.width / 2) * 2;
    const y = size.height / 2 + (at.y - size.height / 2) * 2;
    return x < free.left || x > free.right || y < free.top || y > free.bottom;
  });
  return { zoom, isCut: outside.length > 0 };
}

async function expectInView(page: Page, extent: Extent, what: string) {
  const [west, south, east, north] = await boundsOf(page);
  const [[minLng, minLat], [maxLng, maxLat]] = extent;
  expect(minLng, `${what}: west edge in view`).toBeGreaterThanOrEqual(west);
  expect(maxLng, `${what}: east edge in view`).toBeLessThanOrEqual(east);
  expect(minLat, `${what}: south edge in view`).toBeGreaterThanOrEqual(south);
  expect(maxLat, `${what}: north edge in view`).toBeLessThanOrEqual(north);
}

/** The frame is as tight as it can be: street level, or one step in cuts something off. */
async function expectTightestFit(page: Page, extent: Extent, what: string) {
  const { zoom, isCut } = await oneStepIn(page, extent);
  if (zoom >= STREET_ZOOM - 0.01) return;
  expect(
    isCut,
    `${what}: at zoom ${zoom.toFixed(2)} one step in still holds all the framed content`,
  ).toBe(true);
}

function watchOutline(page: Page) {
  const seen: { extent: Extent | null } = { extent: null };
  page.on('response', async (response) => {
    if (!response.url().includes('/api/region-area?')) return;
    const area = await response.json().catch(() => null);
    seen.extent = area?.geometry
      ? getBoundsFromServiceArea(area.geometry)
      : null;
  });
  return seen;
}

async function framedExtent(
  page: Page,
  person: Place | null,
  outline: { extent: Extent | null },
): Promise<Extent> {
  const isPhone = page.viewportSize()!.width < 768;
  const toggle = page.getByTestId('results-view-toggle');
  if (isPhone) await toggle.getByRole('button', { name: 'List' }).click();
  const places = await topResultPlaces(page);
  if (isPhone) await toggle.getByRole('button', { name: 'Map' }).click();
  await page.waitForTimeout(1500);
  expect(places.length, 'results with a pin').toBeGreaterThan(0);
  const extent = getPersonExtent(person, places, outline.extent);
  expect(extent, 'something is framed').not.toBeNull();
  return extent as Extent;
}

const REGION_SEARCH = {
  location: 'Seattle, Washington, United States',
  coords: '-122.330286,47.603243',
  region: 'place:5363000',
  sllc: '1',
};
const QUICK_LOAD_MS = 2000;
const SHOW_ANYWAY_MS = FIRST_FRAME_WAIT_MS;

for (const viewport of VIEWPORTS) {
  test.describe(`v2 map framing at ${viewport.width}px`, () => {
    test.use({ viewport });

    const views: [string, Record<string, string>][] = [
      ['with a location', LOCATED],
      ['without a location', {}],
      ['of a region', REGION_SEARCH],
    ];
    for (const [name, params] of views) {
      const asksFirst = name === 'without a location' && isLocationRequired();
      const outcome = asksFirst
        ? 'asks for a place and frames no results'
        : 'shows one frame';
      // A person sees the map appear once; without a place the site asks first and the map holds no result.
      test(`the first load ${name} ${outcome}`, async ({ page }) => {
        await recordFrames(page);
        if (asksFirst) {
          await page.goto(searchUrl(params), { waitUntil: 'domcontentloaded' });
          await expect(
            page.getByRole('heading', { name: 'Where should we look?' }),
          ).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
          await page.waitForTimeout(8000);
          expect(await framesOf(page)).toEqual(
            viewport.width < 768 ? [] : [[]],
          );
          return;
        }
        await openMap(page, params);
        await page.waitForTimeout(8000);

        const frames = await framesOf(page);
        expect(frames).toHaveLength(1);
        expect(frames[0].length).toBeGreaterThan(0);
      });
    }

    // Fails 2026-12-24 (Norse ac7337924, Norse-API bc6fc22d): (390 and 1280) the check sees no final map frame after a slow area outline. Also fails on development; cause not examined.
    test('a 2 s area outline opens the map on its final frame', async ({
      page,
    }) => {
      await page.route('**/api/region-area?*', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, QUICK_LOAD_MS));
        await route.continue();
      });
      await recordFrames(page);
      await openMap(page, REGION_SEARCH);
      await page.waitForTimeout(SHOW_ANYWAY_MS + 6000);

      const frames = await framesOf(page);
      expect(frames).toHaveLength(1);
      expect(frames[0].length).toBeGreaterThan(0);
      await expect(getSearchMap(page)).toHaveClass(/maplibregl-map/);
    });

    // Fails 2026-12-24 (Norse ac7337924, Norse-API bc6fc22d): (390) the map does not show when the map search never returns. Also fails on development; cause not examined.
    test('a map search that never returns shows the map after the first-frame wait', async ({
      page,
    }) => {
      await page.route('**/api/region-area?*', () => {});
      await openMap(page, REGION_SEARCH);
      const map = page.getByTestId('search-map');
      await map.waitFor({ state: 'attached', timeout: UI_SHELL_TIMEOUT_MS });
      await expect(map).toBeHidden();

      await expect(map).toBeVisible({
        timeout: SHOW_ANYWAY_MS + UI_SHELL_TIMEOUT_MS,
      });
      await expect(map).toHaveAttribute('data-map-bounds', /,/);
    });

    // Fails 2026-12-24 (Norse ac7337924, Norse-API bc6fc22d): (1280) a slow result load ends in the 300 s test limit. Also fails on development; cause not examined.
    test('a 2 s result load never shows a map without its results', async ({
      page,
    }) => {
      test.skip(viewport.width < 768, 'the phone map opens after the list');
      await openMap(page, REGION_SEARCH);
      await settledMap(page);
      await page.route('**/api/v2-search?*', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, QUICK_LOAD_MS));
        await route.continue();
      });
      const box = page.getByTestId('search-inline-input');
      await box.fill('shelter in tacoma');
      await box.press('Enter');
      await page.waitForURL(/shelter/);
      const frames: number[] = [];
      for (let tick = 0; tick < 40; tick++) {
        frames.push(
          await page.evaluate(() => {
            const map = document.querySelector<HTMLElement>(
              '[data-testid="search-map"]',
            );
            if (!map || getComputedStyle(map).visibility === 'hidden')
              return -1;
            return map.querySelectorAll('.custom-marker').length;
          }),
        );
        await page.waitForTimeout(250);
      }
      expect(frames).not.toContain(0);
      expect(frames[frames.length - 1]).toBeGreaterThan(0);
    });

    test('a located search frames the person and the near results as tightly as it can', async ({
      page,
    }) => {
      const outline = watchOutline(page);
      await openMap(page, LOCATED);
      await settledMap(page);
      const extent = await framedExtent(page, PERSON, outline);

      await expectInView(page, extent, 'the first frame');
      await expectTightestFit(page, extent, 'first load, located search');
    });

    test('a located search with close results frames them as tightly as it can', async ({
      page,
    }) => {
      const outline = watchOutline(page);
      await openMap(page, CLOSE_RESULTS);
      await settledMap(page);
      const extent = await framedExtent(page, DOWNTOWN, outline);

      await expectInView(page, extent, 'the close-results frame');
      await expectTightestFit(page, extent, 'first load, close results');
    });

    test('a region search frames the whole outline as tightly as it can', async ({
      page,
    }) => {
      const outline = watchOutline(page);
      await openMap(page, REGION_SEARCH);
      await settledMap(page);
      expect(outline.extent, 'the region outline loaded').not.toBeNull();
      const extent = await framedExtent(page, null, outline);

      await expectInView(page, extent, 'the region frame');
      await expectTightestFit(page, extent, 'first load, region search');
    });

    const recenterCases: [string, Record<string, string>, Place | null][] = [
      ['a located search', LOCATED, PERSON],
      ['a region search', REGION_SEARCH, null],
    ];
    for (const [name, params, person] of recenterCases) {
      test(`Recenter after a drag on ${name} returns to the frame, as tight as the first one`, async ({
        page,
      }) => {
        const outline = watchOutline(page);
        await openMap(page, params);
        await settledMap(page);
        const extent = await framedExtent(page, person, outline);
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
        await expectInView(page, extent, 'the recentered frame');
        await expectTightestFit(page, extent, `Recenter, ${name}`);
      });
    }
  });
}

const WALK_PERSON: [number, number] = [-122.297067, 47.677752];
const WALK_SEARCH = {
  query_type: 'hybrid',
  location:
    '2800 Northeast 68th Street, Seattle, Washington 98115, United States',
  coords: WALK_PERSON.join(),
  sllc: '1',
  distance: '2',
};
const BIG_MOVE_SHARE = 0.08;
const RECENTER_WAIT_MS = 1800;
const LOADING_DELAY_MS = 2500;
const LOADING_SHOWN_MS = 1500;
const MAP_DATA_HELD_MS = 6000;

const centerOf = (bounds: number[]) => [
  (bounds[0] + bounds[2]) / 2,
  (bounds[1] + bounds[3]) / 2,
];

async function farthestCard(page: Page, frame: number[]) {
  const cards = page.locator('[data-search-result] [id]:visible');
  const [frameLng, frameLat] = centerOf(frame);
  let best = { index: 0, distance: -1 };
  for (let index = 0; index < FRAME_RESULT_COUNT; index++) {
    await cards.nth(index).hover();
    await page.waitForTimeout(150);
    const place = await getSearchMap(page).getAttribute('data-linked-place');
    if (!place) continue;
    const [lng, lat] = place.split(',').map(Number);
    const distance = Math.hypot(lng - frameLng, lat - frameLat);
    if (distance > best.distance) best = { index, distance };
  }
  return cards.nth(best.index);
}

async function openCardOf(card: Locator) {
  await card.scrollIntoViewIfNeeded();
  const box = (await card.boundingBox())!;
  await card.click({ position: { x: box.width - 6, y: box.height / 2 } });
}

const EDMONDS_PERSON: [number, number] = [-122.352506, 47.783456];
const EDMONDS_SEARCH = {
  query_type: 'hybrid',
  location: '23710 Edmonds Way, Edmonds, Washington 98026, United States',
  coords: EDMONDS_PERSON.join(),
  distance: '25',
  sort: 'distance',
  sllc: '1',
};
const RESULTS_SCANNED = 25;
const CARD_FRAME_CASES = [
  ['near', 'nearest'],
  ['far', 'farthest'],
] as const;

async function frameAfterClickingCard(page: Page, which: 'near' | 'far') {
  const cards = page.locator('[data-search-result] [id]:visible');
  const count = Math.min(await cards.count(), RESULTS_SCANNED);
  let chosen: {
    index: number;
    pin: [number, number];
    distance: number;
  } | null = null;
  for (let index = 0; index < count; index++) {
    await cards.nth(index).scrollIntoViewIfNeeded();
    await cards.nth(index).hover();
    await page.waitForTimeout(150);
    const place = await getSearchMap(page).getAttribute('data-linked-place');
    if (!place) continue;
    const pin = place.split(',').map(Number) as [number, number];
    const distance = Math.hypot(
      pin[0] - EDMONDS_PERSON[0],
      pin[1] - EDMONDS_PERSON[1],
    );
    const isBetter =
      !chosen ||
      (which === 'near'
        ? distance < chosen.distance
        : distance > chosen.distance);
    if (isBetter) chosen = { index, pin, distance };
  }
  expect(chosen, 'a result with a pin').not.toBeNull();
  const card = cards.nth(chosen!.index);
  await card.scrollIntoViewIfNeeded();
  await openCardOf(card);
  await page.waitForTimeout(RECENTER_WAIT_MS);
  return { pin: chosen!.pin, bounds: await boundsOf(page) };
}

for (const viewport of VIEWPORTS) {
  test.describe(`v2 map follows the results at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('a card click keeps the searched place in view and Recenter returns to the start view (a phone shows the start view again)', async ({
      page,
    }) => {
      await openMap(page, WALK_SEARCH);
      await settledMap(page);
      const frame = await boundsOf(page);
      const recenter = page.getByTestId('map-recenter');
      await expect(recenter).toBeHidden();

      if (viewport.width < 768) {
        await page
          .getByTestId('results-view-toggle')
          .getByRole('button', { name: 'List' })
          .click();
      }
      const card = await farthestCard(page, frame);
      await openCardOf(card);
      if (viewport.width < 768) {
        await page
          .getByTestId('results-view-toggle')
          .getByRole('button', { name: 'Map' })
          .click();
      }
      await page.waitForTimeout(RECENTER_WAIT_MS);

      const moved = await boundsOf(page);
      expect(WALK_PERSON[0]).toBeGreaterThan(moved[0]);
      expect(WALK_PERSON[0]).toBeLessThan(moved[2]);
      expect(WALK_PERSON[1]).toBeGreaterThan(moved[1]);
      expect(WALK_PERSON[1]).toBeLessThan(moved[3]);

      if (viewport.width < 768) {
        await expect(recenter).toBeHidden();
        return;
      }
      const [fromLng, fromLat] = centerOf(frame);
      const [toLng, toLat] = centerOf(moved);
      const isBigMove =
        Math.abs(toLng - fromLng) > (frame[2] - frame[0]) * BIG_MOVE_SHARE ||
        Math.abs(toLat - fromLat) > (frame[3] - frame[1]) * BIG_MOVE_SHARE;
      expect(isBigMove, 'the farthest card moves the map').toBe(true);
      await expect(recenter).toBeVisible();
      await recenter.click();
      await expect(recenter).toBeHidden();
      await page.waitForTimeout(RECENTER_WAIT_MS);
      expectSameBounds(await boundsOf(page), frame);
    });

    for (const [which, label] of CARD_FRAME_CASES) {
      test(`a card click on the ${label} of the first ${RESULTS_SCANNED} results frames the person and its pin as tightly as it can`, async ({
        page,
      }) => {
        test.skip(
          viewport.width < 768,
          'a phone card click happens on the List; switching to Map closes the card and shows the start view',
        );
        await openMap(page, EDMONDS_SEARCH);
        await settledMap(page);
        const { pin } = await frameAfterClickingCard(page, which);
        const framed: Extent = [
          [
            Math.min(EDMONDS_PERSON[0], pin[0]),
            Math.min(EDMONDS_PERSON[1], pin[1]),
          ],
          [
            Math.max(EDMONDS_PERSON[0], pin[0]),
            Math.max(EDMONDS_PERSON[1], pin[1]),
          ],
        ];
        await expectInView(page, framed, 'the person and the clicked pin');
        await expectTightestFit(page, framed, `card click (${which} pin)`);
      });
    }

    // A person who waits for the map wants to see that it loads, so that they do not read old pins as the answer.
    test('the map greys out while new results load', async ({ page }) => {
      await openMap(page, WALK_SEARCH);
      await settledMap(page);
      const loading = page.getByTestId('map-area-loading');
      await expect(loading).toHaveAttribute('data-shown', 'false');

      await page.route('**/api/v2-search?*', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, LOADING_DELAY_MS));
        await route.continue();
      });
      await page.evaluate(() => {
        const next = new URL(window.location.href);
        next.searchParams.set('query', 'shelter');
        window.history.pushState(null, '', next.href);
      });
      await expect(loading).toHaveAttribute('data-shown', 'true', {
        timeout: LOADING_SHOWN_MS,
      });
      await expect(loading).toHaveCSS('opacity', '1');
      await expect(loading).toHaveAttribute('data-shown', 'false', {
        timeout: UI_SHELL_TIMEOUT_MS,
      });
    });
  });
}

// A person who opens the results wants to see that the map loads, so that an empty map is not read as no services.
test('the map greys out while it first loads', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS[0]);
  const site = new URL(baseURL).origin;
  let releaseMapData = () => {};
  const isReleased = new Promise<void>((resolve) => (releaseMapData = resolve));
  await page.route(
    (url) => url.origin !== site,
    async (route) => {
      await isReleased;
      await route.continue();
    },
  );
  await openMap(page, LOCATED);
  const loading = page.getByTestId('map-area-loading');
  await expect(page.locator('.maplibregl-canvas')).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await expect(loading).toHaveAttribute('data-shown', 'true');
  await expect(loading).toHaveCSS('opacity', '1');
  await page.waitForTimeout(MAP_DATA_HELD_MS);
  await expect(loading).toHaveAttribute('data-shown', 'true');
  releaseMapData();
  await expect(loading).toHaveAttribute('data-shown', 'false', {
    timeout: UI_SHELL_TIMEOUT_MS,
  });
});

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
        if (!card) return null;
        const bars = list.querySelectorAll(
          '[data-testid="results-bar"], [data-pinned]',
        );
        const covered = Math.max(
          list.getBoundingClientRect().top,
          ...[...bars].map((bar) => bar.getBoundingClientRect().bottom),
        );
        return card.getBoundingClientRect().top - covered;
      });
      expect(gap).not.toBeNull();
      expect(gap!).toBeGreaterThanOrEqual(0);
    }
  });
});

// Fails 2026-12-24 (Norse ac7337924, Norse-API bc6fc22d): the resource page map does not reach the expected state. Also fails on development; cause not examined.
test('a resource page map fits once and keeps the view after that', async ({
  page,
}) => {
  await page.goto(searchUrl(LOCATED), { waitUntil: 'domcontentloaded' });
  await waitForSearchResultsSettled(page);
  const href = await page
    .locator('[data-search-result] a[href*="/search/"]')
    .first()
    .getAttribute('href');
  await page.goto(new URL(href!, baseURL).href);
  const map = page.getByTestId('search-map');
  await expect(map).toHaveAttribute('data-fit-count', /\d/, {
    timeout: UI_SHELL_TIMEOUT_MS,
  });
  const fits = await map.getAttribute('data-fit-count');
  await page.waitForTimeout(5000);
  await expect(map).toHaveAttribute('data-fit-count', fits!);
});

for (const viewport of VIEWPORTS) {
  // Fails 2026-12-24 (Norse ac7337924, Norse-API bc6fc22d): (390 and 1280) a single pin does not stop at the expected zoom. Also fails on development; cause not examined.
  test(`a single pin stops at street level, zoom ${STREET_ZOOM}, at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto(searchUrl(LOCATED), { waitUntil: 'domcontentloaded' });
    await waitForSearchResultsSettled(page);
    const href = await page
      .locator('[data-search-result] a[href*="/search/"]')
      .first()
      .getAttribute('href');
    await page.goto(new URL(href!, baseURL).href);
    const map = page.getByTestId('search-map');
    await expect(map).toHaveAttribute('data-fit-count', /\d/, {
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await page.waitForTimeout(2500);

    expect(await map.locator('.custom-marker').count()).toBe(1);
    const zoom = Number(await map.getAttribute('data-map-zoom'));
    expect(zoom, `zoom of the single-pin frame`).toBeGreaterThanOrEqual(
      STREET_ZOOM - 0.01,
    );
    expect(zoom).toBeLessThanOrEqual(STREET_ZOOM + 0.01);
  });
}

// A person who opens All wants every place of the list on the map, not a part of them.
test('at 1280 the map draws every pin of the All list', async ({ page }) => {
  test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
  await page.setViewportSize({ width: 1280, height: 900 });
  const params = { ...SEATTLE, relevance_cutoff: 'loose' };
  const answer = await page.request.get(
    new URL(
      `api/search-pins?${new URLSearchParams({ v2: '1', query: 'food', locale: LOCALE, ...params })}`,
      baseURL.endsWith('/') ? baseURL : `${baseURL}/`,
    ).href,
  );
  expect(answer.ok()).toBe(true);
  const { pins } = (await answer.json()) as { pins: SearchPin[] };
  const places = new Set(pins.map((pin) => toPlaceKey(pin.coordinates!))).size;
  expect(places).toBeGreaterThan(0);
  await openTextSearch(page, 'food', params);
  await settledMap(page);

  const zoomOut = page.getByRole('button', { name: 'Zoom out' });
  for (let step = 0; step < 8; step++) await zoomOut.click();

  await expect
    .poll(() => getSearchMapNumber(page, 'data-shown-places'), {
      timeout: UI_SHELL_TIMEOUT_MS,
    })
    .toBe(places);
});
