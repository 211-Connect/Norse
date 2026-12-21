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
  isV2SearchEnabled,
} from './helpers';
import { UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * A pin click on a result the list has not loaded yet loads the list through it,
 * without paging, and scrolls to its card.
 */

const VIEWPORTS = [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
];
const PAGE_SIZE = 25;
const TARGET_PAGE = 3;
const MIN_PIN_SPACING_PX = 14;
const MAP_EDGE_PX = 60;
const person = getCurrentTenant().areaSearch?.address;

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
  expect(person?.coords, 'the site fixture has a located place').toBeDefined();
  url.searchParams.set('location', person!.typed);
  url.searchParams.set('coords', person!.coords!.join());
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

async function settledCardIds(page: Page) {
  await expect(cards(page).first()).toBeAttached({
    timeout: UI_SHELL_TIMEOUT_MS,
  });
  let ids = await cardIds(page);
  await expect(async () => {
    const next = await cardIds(page);
    const grew = next.length !== ids.length;
    ids = next;
    expect(grew, 'the list stopped growing').toBe(false);
  }).toPass({ timeout: UI_SHELL_TIMEOUT_MS, intervals: [1000] });
  return ids;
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

async function searchPage(page: Page, number: number) {
  const url = new URL('/api/v2-search', baseURL);
  url.search = new URL(searchUrl()).search;
  url.searchParams.set('limit', String(PAGE_SIZE));
  url.searchParams.set('locale', 'en');
  url.searchParams.set('include_pins', 'true');
  url.searchParams.set('page', String(number));
  const body = await (await page.request.get(url.href)).json();
  const hitIds: string[] = body.search.hits.hits.map(
    (hit: { _id: string }) => hit._id,
  );
  return { hitIds, pins: body.pins as Pin[] };
}

async function openResultsWithTarget(page: Page) {
  const loaded = await openResults(page);
  return { loaded, ...(await searchPage(page, TARGET_PAGE)) };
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

async function waitForMapToSettle(page: Page) {
  let previous = '';
  await expect(async () => {
    const next =
      (await getSearchMap(page).getAttribute('data-map-bounds')) ?? '';
    const moved = next !== previous;
    previous = next;
    expect(moved, 'the map stopped moving').toBe(false);
  }).toPass({ timeout: UI_SHELL_TIMEOUT_MS, intervals: [800] });
}

async function zoomOutToShow(page: Page, pins: Pin[], ids: string[]) {
  for (let step = 0; step < 6; step += 1) {
    await waitForMapToSettle(page);
    try {
      return await placeOfTarget(page, ids, pins);
    } catch {
      await page.getByRole('button', { name: 'Zoom out' }).click();
      await waitForMapToSettle(page);
    }
  }
  return placeOfTarget(page, ids, pins);
}

async function openAndFindUnloadedPin(page: Page) {
  const { pins } = await openResultsWithTarget(page);
  const loaded = await settledCardIds(page);
  const unloaded = pins.filter(
    (pin) =>
      !loaded.includes(pin.id) &&
      !loaded.includes(pin.service_at_location_id ?? ''),
  );
  expect(
    unloaded.length,
    'a pinned result the list has not loaded',
  ).toBeGreaterThan(0);
  const shown = await zoomOutToShow(
    page,
    pins,
    unloaded.map((pin) => pin.id),
  );
  const pin = unloaded.find((candidate) => candidate.id === shown.id)!;
  return { loaded, target: { ...shown, pin } };
}

async function gapBelowStickyBar(page: Page) {
  await expect(picked(page)).toBeInViewport();
  return picked(page).evaluate((card) => {
    const list = card.closest('#search-container')!;
    const bars = list.querySelectorAll(
      '[data-testid="results-bar"], [data-pinned]',
    );
    const covered = Math.max(
      list.getBoundingClientRect().top,
      ...[...bars].map((bar) => bar.getBoundingClientRect().bottom),
    );
    return card.getBoundingClientRect().top - covered;
  });
}

for (const viewport of VIEWPORTS.slice(0, 1)) {
  test.describe(`v2 pin click on the loaded list at ${viewport.width}px`, () => {
    test.skip(!isV2SearchEnabled(), 'Needs a tenant with version2Enabled');
    test.use({ viewport });

    test('loads the list through a pinned result it has not loaded, and picks its card', async ({
      page,
    }) => {
      const asked = trackPageRequests(page);
      const { loaded, target } = await openAndFindUnloadedPin(page);

      await page.mouse.click(target.x, target.y);

      await expect(picked(page)).toHaveAttribute('id', target.id, {
        timeout: UI_SHELL_TIMEOUT_MS,
      });
      expect(new URL(page.url()).searchParams.has('page')).toBe(false);
      expect((await cardIds(page)).slice(0, loaded.length)).toEqual(loaded);
      await expect(picked(page)).toBeInViewport();
      expect(
        asked.length,
        'a page request that loads the result',
      ).toBeGreaterThan(0);
      expect(new Set(asked).size).toBe(asked.length);

      const before = [...asked];
      await showMap(page);
      const again = await placeOfTarget(page, [target.id], [target.pin]);
      await page.mouse.click(again.x, again.y);
      await expect(picked(page)).toHaveAttribute('id', again.id);
      await expect(picked(page)).toBeInViewport();
      expect(asked).toEqual(before);
    });
  });
}

for (const viewport of VIEWPORTS.slice(0, 1)) {
  test.describe(`v2 pin click scroll gap at ${viewport.width}px`, () => {
    test.skip(!isV2SearchEnabled(), 'Needs a tenant with version2Enabled');
    test.use({ viewport });

    test('a loaded result a pin click scrolls to sits below the pinned bar', async ({
      page,
    }) => {
      const { pins } = await openResultsWithTarget(page);
      const loaded = await settledCardIds(page);
      const belowTheFold = await page.evaluate(
        (ids) =>
          ids.filter((id) => {
            const card = document.getElementById(id);
            return !!card && card.getBoundingClientRect().top > innerHeight;
          }),
        loaded,
      );
      const target = await placeOfTarget(
        page,
        pins.map((pin) => pin.id).filter((id) => belowTheFold.includes(id)),
        pins,
      );
      await page.mouse.click(target.x, target.y);
      await expect(picked(page)).toHaveAttribute('id', target.id, {
        timeout: UI_SHELL_TIMEOUT_MS,
      });
      await expect(
        page.locator('#search-container').getByTestId('results-bar'),
        'the sticky bar the card must sit below',
      ).toBeVisible();
      await page.waitForTimeout(1500);
      const gap = await gapBelowStickyBar(page);
      expect(gap).toBeGreaterThanOrEqual(0);
    });
  });
}

const pinCard = (page: Page) => page.getByTestId('pin-card');

async function mapBounds(page: Page) {
  await page.waitForTimeout(1000);
  return getSearchMap(page).getAttribute('data-map-bounds');
}

const SHORT_PAGE = 5;

async function serveShortFirstPage(page: Page) {
  const served = {
    hitIds: [] as string[],
    pins: [] as Pin[],
    limit: 0,
    holdsBack: true,
    releaseLaterPages: () => {
      served.holdsBack = false;
    },
  };
  await page.route(/\/api\/v2-search/, async (route) => {
    const url = new URL(route.request().url());
    const isLater = url.searchParams.has('page');
    if (isLater && served.holdsBack) return route.abort();
    url.searchParams.delete('page');
    const response = await route.fetch({ url: url.href });
    const body = await response.json();
    served.limit = Number(url.searchParams.get('limit'));
    served.pins = body.pins;
    served.hitIds = body.search.hits.hits.map(
      (hit: { _id: string }) => hit._id,
    );
    if (!isLater) {
      body.search.hits.hits = body.search.hits.hits.slice(0, SHORT_PAGE);
      body.search.hits.total = { value: served.limit + served.hitIds.length };
    }
    return route.fulfill({ response, json: body });
  });
  return served;
}

async function rankOnCard(page: Page, id: string) {
  const text = await page
    .locator(`[id="${id}"] [data-testid="result-rank"]`)
    .textContent();
  return text!.replace(/\D/g, '');
}

async function expectPinCard(page: Page, rank: string) {
  const card = pinCard(page);
  await expect(card).toBeInViewport({ timeout: UI_SHELL_TIMEOUT_MS });
  await expect(card.getByTestId('pin-card-rank')).toHaveText(`#${rank}`);
  await expect(card.getByTestId('pin-card-description')).not.toBeEmpty();
  await expect(card.getByRole('button')).toHaveCount(0);
  await expect(card.getByRole('link')).toHaveCount(1);
  await expect(card.getByRole('link', { name: 'See more' })).toBeVisible();
}

test.describe('a tap on a phone pin at 390px', () => {
  test.skip(!isV2SearchEnabled(), 'Needs a tenant with version2Enabled');
  test.use({ viewport: VIEWPORTS[1], hasTouch: true });

  test('opens a popup on the map, and Back from See more keeps the view', async ({
    page,
  }) => {
    const { pins } = await openResultsWithTarget(page);
    await expect(cards(page).first()).toBeAttached();
    const loaded = await cardIds(page);
    const target = await placeOfTarget(page, loaded, pins);
    const rank = await rankOnCard(page, target.id);

    await page.touchscreen.tap(target.x, target.y);

    await expectPinCard(page, rank);
    await expect(getSearchMap(page)).toBeVisible();
    const box = (await pinCard(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(VIEWPORTS[1].width);
    const framed = await mapBounds(page);

    const popup = (await pinCard(page).boundingBox())!;
    const from = popup.y > 250 ? 220 : popup.y + popup.height + 40;
    await page.mouse.move(200, from);
    await page.mouse.down();
    await page.mouse.move(150, from - 40, { steps: 8 });
    await page.mouse.up();
    const panned = await mapBounds(page);
    expect(panned).not.toBe(framed);
    await pinCard(page).getByRole('link', { name: 'See more' }).tap();
    await expect(page).toHaveURL(new RegExp(`/search/${target.pageId}`), {
      timeout: UI_SHELL_TIMEOUT_MS,
    });

    await page.goBack();

    await expect(getSearchMap(page)).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await expect(getSearchMap(page)).toHaveAttribute('data-map-bounds', /,/, {
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await page.waitForTimeout(3000);
    expect(await mapBounds(page)).toBe(panned);
  });

  test('numbers a result the list has not loaded, and stays on the map', async ({
    page,
  }) => {
    const served = await serveShortFirstPage(page);
    await openResults(page);
    await expect(cards(page).first()).toBeAttached();
    const loaded = await cardIds(page);
    const target = await placeOfTarget(
      page,
      served.hitIds.filter((id) => !loaded.includes(id)),
      served.pins,
    );
    served.releaseLaterPages();

    await page.touchscreen.tap(target.x, target.y);

    const number = pinCard(page).getByTestId('pin-card-rank');
    await expect(number).toBeInViewport({ timeout: UI_SHELL_TIMEOUT_MS });
    const rank = (await number.textContent())!.slice(1);
    expect(Number(rank)).toBeGreaterThan(SHORT_PAGE);
    await expectPinCard(page, rank);
    await expect(getSearchMap(page)).toBeVisible();

    await page
      .getByTestId('results-view-toggle')
      .getByRole('button', { name: 'List' })
      .tap();
    expect(await rankOnCard(page, target.id)).toBe(rank);
  });
});

test.describe('a tap on a pin with several services at 390px', () => {
  test.use({ viewport: VIEWPORTS[1], hasTouch: true });

  test('pages through every service at the address', async ({ page }) => {
    await openResults(page);
    const map = getSearchMap(page);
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

    const card = page.getByTestId('pin-card');
    const pager = page.getByTestId('pin-pager');
    const label = page.getByTestId('pin-pager-label');
    await expect(pager).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
    const total = spot!.names;
    const seen: string[] = [];
    for (let index = 1; index <= total; index += 1) {
      await expect(label).toHaveText(
        `Service ${index} of ${total} at this address`,
      );
      await expect(card.getByRole('link', { name: 'See more' })).toBeVisible();
      seen.push((await card.innerText()).trim());
      if (index < total) await page.getByTestId('pin-pager-next').tap();
    }
    expect(new Set(seen).size, 'a different service on each step').toBe(total);

    await page.getByTestId('pin-pager-next').tap();
    await expect(label).toHaveText(`Service 1 of ${total} at this address`);
    await expect
      .poll(async () => (await card.innerText()).trim())
      .toBe(seen[0]);
    await page.getByTestId('pin-pager-prev').tap();
    await expect(label).toHaveText(
      `Service ${total} of ${total} at this address`,
    );
    await expect
      .poll(async () => (await card.innerText()).trim())
      .toBe(seen[total - 1]);
    await expect(map).toBeVisible();
  });
});

test.describe('a pin click past a short first page at 1280px', () => {
  test.skip(!isV2SearchEnabled(), 'Needs a tenant with version2Enabled');
  test.use({ viewport: VIEWPORTS[0] });

  test('loads the list through the result and picks its card', async ({
    page,
  }) => {
    const served = await serveShortFirstPage(page);
    await openResults(page);
    const loaded = await cardIds(page);
    const target = await placeOfTarget(
      page,
      served.hitIds.filter((id) => !loaded.includes(id)),
      served.pins,
    );
    served.releaseLaterPages();

    await page.mouse.click(target.x, target.y);

    await expect(picked(page)).toHaveAttribute('id', target.id, {
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await expect(pinCard(page)).toHaveCount(0);
  });

  test('stays on the results when a later page fails to load', async ({
    page,
  }) => {
    const served = await serveShortFirstPage(page);
    await openResults(page);
    const loaded = await cardIds(page);
    const target = await placeOfTarget(
      page,
      served.hitIds.filter((id) => !loaded.includes(id)),
      served.pins,
    );

    await page.mouse.click(target.x, target.y);
    await page.waitForTimeout(5000);

    expect(new URL(page.url()).pathname).toMatch(/\/search$/);
    expect(
      await cardIds(page),
      'the first page cards stay after the later page fails',
    ).toEqual(expect.arrayContaining(loaded));
  });
});
