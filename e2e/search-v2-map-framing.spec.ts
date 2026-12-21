import type { Locator, Page, Route } from '@playwright/test';

import {
  FRAME_RESULT_COUNT,
  getPersonExtent,
} from '../src/app/(app)/shared/components/map/map-shared';
import { baseURL } from '../playwright.config';
import {
  dragSearchMap,
  expect,
  findBareMapSpot,
  findPointInMapView,
  getSearchMap,
  getSearchMapBounds,
  getSearchMapView,
  getSharedListMapPoints,
  isLocationRequiredLive,
  isPlaceInMapView,
  isV2SearchEnabled,
  LOCALE,
  restingView,
  showMapTab,
  test,
  waitForMapPinsLoaded,
  waitForSearchResultsSettled,
} from './helpers';
import {
  ASYNC_UI_TIMEOUT_MS,
  SEARCH_NAV_TIMEOUT_MS,
  STAYS_STILL_MS,
  UI_SHELL_TIMEOUT_MS,
} from './timeouts';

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
  await showMapTab(page);
}

async function settledMap(page: Page) {
  if (page.viewportSize()!.width >= 768) {
    await waitForSearchResultsSettled(page);
    await waitForMapPinsLoaded(page);
  }
  await expect(getSearchMap(page)).toHaveAttribute('data-map-bounds', /,/, {
    timeout: UI_SHELL_TIMEOUT_MS,
  });
  await restingView(page);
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

test.skip(!isV2SearchEnabled(), 'This site runs v1 search');

const REGION = { region: 'place:5363000', location: 'Seattle, WA' };
const QUICK_LOAD_MS = 2000;
const SHOW_ANYWAY_MS = 4000;
const LOAD_SLACK_MS = 3000;

for (const viewport of VIEWPORTS) {
  test.describe(`v2 map framing at ${viewport.width}px`, () => {
    test.use({ viewport });

    const views: [string, Record<string, string>][] = [
      ['with a location', LOCATED],
      ['without a location', {}],
      ['of a region', REGION],
    ];
    for (const [name, params] of views) {
      test(`the first load ${name} shows one frame`, async ({ page }) => {
        test.skip(
          name === 'without a location' && isLocationRequiredLive(),
          'a site that requires a place shows no map before a place is set',
        );
        await recordFrames(page);
        await openMap(page, params);
        await page.waitForTimeout(8000);

        const frames = await framesOf(page);
        expect(frames).toHaveLength(1);
        expect(frames[0].length).toBeGreaterThan(0);
      });
    }

    test('a 2 s area outline opens the map on its final frame', async ({
      page,
    }) => {
      await page.route('**/api/region-area?*', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, QUICK_LOAD_MS));
        await route.continue();
      });
      await recordFrames(page);
      await openMap(page, REGION);
      await page.waitForTimeout(SHOW_ANYWAY_MS + 6000);

      const frames = await framesOf(page);
      expect(frames).toHaveLength(1);
      expect(frames[0].length).toBeGreaterThan(0);
      await expect(getSearchMap(page)).toHaveClass(/maplibregl-map/);
    });

    test('a map search that never returns shows the map after 4 s', async ({
      page,
    }) => {
      await page.route('**/api/region-area?*', () => {});
      await openMap(page, REGION);
      const map = page.getByTestId('search-map');
      await map.waitFor({ state: 'attached', timeout: UI_SHELL_TIMEOUT_MS });
      await expect(map).toBeHidden();

      await expect(map).toBeVisible({
        timeout: SHOW_ANYWAY_MS + LOAD_SLACK_MS,
      });
      await expect(map).toHaveAttribute('data-map-bounds', /,/);
    });

    test('a 2 s result load never shows a map without its results', async ({
      page,
    }) => {
      test.skip(viewport.width < 768, 'the phone map opens after the list');
      await openMap(page, REGION);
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

    test('a located search frames the person and the near results', async ({
      page,
    }) => {
      await openMap(page, LOCATED);
      await settledMap(page);
      const [west, south, east, north] = await getSearchMapBounds(page);

      expect(PERSON[0]).toBeGreaterThan(west);
      expect(PERSON[0]).toBeLessThan(east);
      expect(PERSON[1]).toBeGreaterThan(south);
      expect(PERSON[1]).toBeLessThan(north);
    });

    test('Recenter shows after a drag and returns to the frame', async ({
      page,
    }) => {
      await openMap(page, LOCATED);
      await settledMap(page);
      const frame = await getSearchMapBounds(page);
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
      await expect(async () => {
        expectSameBounds(await getSearchMapBounds(page), frame);
      }).toPass({ timeout: ASYNC_UI_TIMEOUT_MS });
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
    const [west, south, east, north] = await getSearchMapBounds(page);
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
  await page.waitForTimeout(FIT_COUNT_STILL_MS);
  await expect(map).toHaveAttribute('data-fit-count', fits!);
});

const FIT_COUNT_STILL_MS = 5000;
const SPOKANE = [-117.426, 47.6588];

async function searchAgain(page: Page, query: string) {
  if (page.viewportSize()!.width < 768) {
    await page.getByTestId('map-search-bar').click();
  }
  const box = page.getByTestId('search-inline-input');
  await box.fill(query);
  await box.press('Enter');
}

for (const viewport of VIEWPORTS) {
  test.describe(`v2 map with faked answers and moves (walk 4) at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('4.9 one far result among the top ten stays in the list and out of the first view', async ({
      page,
    }) => {
      await openMap(page, LOCATED);
      await settledMap(page);
      const map = getSearchMap(page);
      const fitsBefore = await map.getAttribute('data-fit-count');
      let farName = '';
      await page.route('**/api/v2-search?*', async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        const hit = body.search.hits.hits[2]._source;
        farName = hit.name;
        hit.location.point.coordinates = SPOKANE;
        await route.fulfill({ response, json: body });
      });
      await searchAgain(page, 'shelter');
      await expect
        .poll(() => farName, { timeout: SEARCH_NAV_TIMEOUT_MS })
        .not.toBe('');
      await expect(page.getByTestId('resource-link').nth(2)).toContainText(
        farName,
        { timeout: SEARCH_NAV_TIMEOUT_MS },
      );
      await showMapTab(page);
      await expect
        .poll(() => map.getAttribute('data-fit-count'), {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        })
        .not.toBe(fitsBefore);
      await restingView(page);
      expect(await isPlaceInMapView(page, SPOKANE)).toBe(false);
      expect(await isPlaceInMapView(page, PERSON)).toBe(true);
    });

    test('4.10 Recenter shows after zooming in or out and goes back; it does not cover the legend', async ({
      page,
    }) => {
      await openMap(page, LOCATED);
      await settledMap(page);
      const frame = await getSearchMapBounds(page);
      const recenter = page.getByTestId('map-recenter');
      for (const name of ['Zoom in', 'Zoom out']) {
        await page.getByRole('button', { name }).click();
        await expect(recenter).toBeVisible();
        const info = page.getByRole('button', { name: 'Map legend' });
        if (viewport.width < 768) {
          if ((await info.getAttribute('aria-expanded')) !== 'true') {
            await info.click();
          }
          await expect(info).toHaveAttribute('aria-expanded', 'true');
        }
        await expect(page.getByTestId('map-legend')).toBeVisible();
        if (await info.isVisible()) {
          expect(
            await info.evaluate((element) => {
              const box = element.getBoundingClientRect();
              const hit = document.elementFromPoint(
                box.x + box.width / 2,
                box.y + box.height / 2,
              );
              return element.contains(hit);
            }),
            'the legend info button takes a click',
          ).toBe(true);
        }
        const legend = (await page.getByTestId('map-legend').boundingBox())!;
        const button = (await recenter.boundingBox())!;
        const covered = [
          legend,
          ...(viewport.width < 768 ? [(await info.boundingBox())!] : []),
        ];
        for (const other of covered) {
          expect(
            button.x + button.width <= other.x ||
              other.x + other.width <= button.x ||
              button.y + button.height <= other.y ||
              other.y + other.height <= button.y,
            'Recenter covers the legend or its info button',
          ).toBe(true);
        }
        await recenter.click();
        await expect(recenter).toBeHidden();
        await expect(async () => {
          expectSameBounds(await getSearchMapBounds(page), frame);
        }).toPass({ timeout: ASYNC_UI_TIMEOUT_MS });
        await restingView(page);
      }
    });

    test('4.11 a click on bare map offers "add your location"; a move, a zoom or a scroll takes it away; taking it sets the place', async ({
      page,
    }) => {
      await openMap(page, LOCATED);
      await settledMap(page);
      const bubble = page.getByTestId('location-bubble');
      const offer = async () => {
        await settledMap(page);
        const spot = await findBareMapSpot(page);
        await page.mouse.click(spot.x, spot.y);
        await expect(bubble).toHaveCount(1);
        return spot;
      };

      await offer();
      await dragSearchMap(page, 60, 40);
      await expect(bubble).toHaveCount(0, { timeout: BUBBLE_EVENT_CLOSE_MS });

      const spot = await offer();
      await page.mouse.move(spot.x, spot.y + 30);
      await page.mouse.wheel(0, -400);
      await expect(bubble).toHaveCount(0, { timeout: BUBBLE_EVENT_CLOSE_MS });

      await offer();
      await page.getByRole('button', { name: 'Zoom out' }).click();
      await expect(bubble).toHaveCount(0, { timeout: BUBBLE_EVENT_CLOSE_MS });

      const coords = new URL(page.url()).searchParams.get('coords');
      await expect(async () => {
        await dragSearchMap(page, 90, -70);
        await offer();
        await bubble.click();
        await expect
          .poll(() => new URL(page.url()).searchParams.get('coords'), {
            timeout: ASYNC_UI_TIMEOUT_MS,
          })
          .not.toBe(coords);
      }, 'a click on a spot with an address sets the place; water gives none').toPass(
        {
          timeout: SEARCH_NAV_TIMEOUT_MS * 3,
        },
      );
    });

    test('4.14 a place with no services says so and gives a way out', async ({
      page,
    }) => {
      await openMap(page, LOCATED);
      await settledMap(page);
      await page.route('**/api/v2-search?*', async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        body.search.hits.hits = [];
        body.search.hits.total = { value: 0, relation: 'eq' };
        body.pins = [];
        await route.fulfill({ response, json: body });
      });
      await searchAgain(page, 'shelter');
      const none = page.getByTestId('no-results-card');
      await expect(none).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(none.getByTestId('no-results-call')).toBeVisible();
      await expect(none.getByTestId('no-results-call')).toHaveAttribute(
        'href',
        /^tel:/,
      );
    });

    test('4.15 a slow search for a new place keeps the view until the answer, then moves', async ({
      page,
    }) => {
      await openMap(page, LOCATED);
      await settledMap(page);
      const view = await getSearchMapView(page);
      const releaseAnswer = Promise.withResolvers<void>();
      await page.route('**/api/v2-search?*', async (route) => {
        await releaseAnswer.promise;
        await route.continue();
      });
      const asked = page.waitForRequest('**/api/v2-search?*', {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await searchAgain(page, 'food in tacoma');
      await asked;
      await page.waitForTimeout(STAYS_STILL_MS);
      expect(await getSearchMapView(page)).toBe(view);
      releaseAnswer.resolve();
      await waitForSearchResultsSettled(page);
      await showMapTab(page);
      await expect
        .poll(() => getSearchMapView(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
        .not.toBe(view);
    });
  });
}

async function hoverCanvasPin(pin: Locator) {
  await pin.hover({ force: true });
}

const BUBBLE_EVENT_CLOSE_MS = 2_000;
const SCROLL_TOLERANCE_PX = 1;
const MAP_FOOTER_GAP_MAX_PX = 24;
const DESKTOP_VIEWPORTS = [
  { width: 1280, height: 900 },
  { width: 1280, height: 1000 },
];

for (const viewport of VIEWPORTS) {
  test.describe(`v2 map loading on a place change (walk 4) at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('4.18 changing the place shows a loading state on the map until the outline arrives', async ({
      page,
    }) => {
      await openMap(page, LOCATED);
      await settledMap(page);
      const releaseAnswer = Promise.withResolvers<void>();
      const slow = async (route: Route) => {
        await releaseAnswer.promise;
        await route.continue();
      };
      await page.route('**/api/region-area?*', slow);
      await searchAgain(page, 'food in tacoma');
      const veil = page.getByTestId('map-area-loading');
      await expect(veil).toHaveAttribute('data-shown', 'true', {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      releaseAnswer.resolve();
      await expect(veil).toHaveAttribute('data-shown', 'false', {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
    });
  });
}

for (const viewport of DESKTOP_VIEWPORTS) {
  test.describe(`v2 map on a computer (walk 4) at ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('4.19 the map stays put when the results scroll and fills the height between the toolbar and the footer', async ({
      page,
    }) => {
      await openMap(page, LOCATED);
      await settledMap(page);
      const map = getSearchMap(page);
      const boxOf = async (locator: typeof map) =>
        (await locator.boundingBox())!;
      const start = await boxOf(map);
      const toolbar = await boxOf(page.getByTestId('results-bar'));
      const footer = await boxOf(page.locator('footer').first());
      expect(start.y).toBeGreaterThanOrEqual(toolbar.y + toolbar.height);
      expect(start.y + start.height).toBeLessThanOrEqual(footer.y);
      expect(footer.y - (start.y + start.height)).toBeLessThanOrEqual(
        MAP_FOOTER_GAP_MAX_PX,
      );

      const list = page.locator('#search-container');
      const scrollRoom = await list.evaluate(
        (element) => element.scrollHeight - element.clientHeight,
      );
      expect(scrollRoom).toBeGreaterThan(viewport.height / 2);

      const scrolledTo = new Set<number>();
      for (const fraction of [0.3, 0.6, 1]) {
        await list.evaluate(
          (element, to) => element.scrollTo(0, to),
          Math.floor(scrollRoom * fraction),
        );
        await page.evaluate(() => window.scrollTo(0, 400));
        scrolledTo.add(await list.evaluate((element) => element.scrollTop));
        const now = await boxOf(map);
        expect(Math.abs(now.y - start.y)).toBeLessThanOrEqual(
          SCROLL_TOLERANCE_PX,
        );
        expect(Math.abs(now.height - start.height)).toBeLessThanOrEqual(
          SCROLL_TOLERANCE_PX,
        );
      }
      expect(scrolledTo.size).toBeGreaterThan(1);
    });

    test('4.20 hovering a shared pin shows the phone popup with next and previous service', async ({
      page,
    }) => {
      await openMap(page, LOCATED);
      await settledMap(page);
      await expect(getSharedListMapPoints(page).first()).toBeAttached({
        timeout: UI_SHELL_TIMEOUT_MS,
      });
      const pin = await findPointInMapView(page, getSharedListMapPoints(page));
      await hoverCanvasPin(pin);
      const popup = page.getByTestId('pin-card');
      const pager = page.getByTestId('pin-pager');
      await expect(
        popup.or(page.locator('.maplibregl-popup-content')).first(),
        'the hover reached the pin',
      ).toBeVisible({ timeout: ASYNC_UI_TIMEOUT_MS });
      await expect(pager).toBeVisible();
      await expect(popup.getByTestId('pin-card-rank')).toHaveText(/\d/);
      await expect(popup.getByTestId('pin-card-description')).toBeVisible();

      const rank = popup.getByTestId('pin-card-rank');
      const first = await rank.innerText();
      await pager.getByTestId('pin-pager-next').hover();
      await expect(popup).toBeVisible();
      await pager.getByTestId('pin-pager-next').click();
      await expect(rank).not.toHaveText(first);
      await pager.getByTestId('pin-pager-prev').click();
      await expect(rank).toHaveText(first);
    });
  });
}
