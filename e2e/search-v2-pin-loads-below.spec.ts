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
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';
import { cutList, listedIds } from './v2-api/list-answer';

/**
 * A pin click on a result the list has not loaded yet loads the list through it,
 * without paging, and scrolls to its card.
 */

const tenant = getCurrentTenant();
const VIEWPORTS = [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
];
const PAGE_SIZE = 100;
const TARGET_PAGE = 3;
const MIN_PIN_SPACING_PX = 14;
const MAP_EDGE_PX = 60;
const PERSON = [-122.3599, 47.6405];
const RADIUS_MILES = 10;

type Pin = {
  id: string;
  service_at_location_id?: string | null;
  lat: number;
  lng: number;
};

function searchUrl(query = 'food'): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', query);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', '2453 1st Ave W');
  url.searchParams.set('coords', PERSON.join());
  url.searchParams.set('distance', String(RADIUS_MILES));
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

async function openResults(page: Page, href = searchUrl()) {
  await page.goto(href, { waitUntil: 'domcontentloaded' });
  await waitForSearchResultsSettled(page);
  await expect(cards(page).first()).toBeAttached({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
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

async function searchPage(page: Page, href: string, number: number) {
  const url = new URL('/api/v2-search', baseURL);
  url.search = new URL(href).search;
  url.searchParams.set('limit', String(PAGE_SIZE));
  url.searchParams.set('locale', 'en');
  url.searchParams.set('include_pins', 'true');
  url.searchParams.set('page', String(number));
  const body = await (await page.request.get(url.href)).json();
  const hitIds = listedIds(body);
  return { hitIds, pins: body.pins as Pin[] };
}

async function openResultsWithTarget(page: Page, href: string, number: number) {
  const loaded = await openResults(page, href);
  return { loaded, ...(await searchPage(page, href, number)) };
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
  expect(gap).toBeGreaterThanOrEqual(0);
}

for (const viewport of VIEWPORTS.slice(0, 1)) {
  test.describe(`v2 pin click past the loaded results at ${viewport.width}px`, () => {
    test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
    test.use({ viewport });

    // A person who taps a pin far down the list wants its card, with every
    // result above it still in the list.
    test('loads the list through the result and scrolls to it, without paging', async ({
      page,
    }) => {
      const asked = trackPageRequests(page);
      const { loaded, hitIds, pins } = await openResultsWithTarget(
        page,
        searchUrl(tenant.broadQuery),
        TARGET_PAGE,
      );
      await expect(page.getByTestId('resource-link')).toHaveCount(PAGE_SIZE);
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
  });
}

const pinCard = (page: Page) => page.getByTestId('pin-card');

async function mapBounds(page: Page) {
  await page.waitForTimeout(1000);
  return getSearchMap(page).getAttribute('data-map-bounds');
}

const SHORT_PAGE = 5;

const askForFirstPageFromBrowser = (page: Page) =>
  page.setExtraHTTPHeaders({ 'next-url': `/${LOCALE}` });

const savedBeforePublish = (pins: (Pin & { group_key?: string })[]) =>
  pins.map(({ group_key: _dropped, ...pin }) => ({
    ...pin,
    id: `saved-${pin.id}`,
  }));

async function serveShortFirstPage(page: Page, { savedPins = false } = {}) {
  await askForFirstPageFromBrowser(page);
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
    served.hitIds = listedIds(body);
    if (savedPins && body.pins) body.pins = savedBeforePublish(body.pins);
    if (!isLater) {
      cutList(body, SHORT_PAGE, served.limit + served.hitIds.length);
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
  test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
  test.use({ viewport: VIEWPORTS[1], hasTouch: true });

  test('opens a popup on the map, and Back from See more keeps the view', async ({
    page,
  }) => {
    const { pins } = await openResultsWithTarget(page, searchUrl(), 1);
    const loaded = await cardIds(page);
    const first = await placeOfTarget(page, loaded, pins);

    await page.touchscreen.tap(first.x, first.y);

    await expectPinCard(page, await rankOnCard(page, first.id));
    await expect(getSearchMap(page)).toBeVisible();
    const box = (await pinCard(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(VIEWPORTS[1].width);
    const framed = await mapBounds(page);

    const from = box.y > 250 ? 220 : box.y + box.height + 40;
    await page.mouse.move(200, from);
    await page.mouse.down();
    await page.mouse.move(150, from - 40, { steps: 8 });
    await page.mouse.up();
    await expect(pinCard(page)).toHaveCount(0);
    const panned = await mapBounds(page);
    expect(panned).not.toBe(framed);

    const target = await placeOfTarget(page, loaded, pins);
    await page.touchscreen.tap(target.x, target.y);
    await expectPinCard(page, await rankOnCard(page, target.id));
    await page.waitForTimeout(3000);
    const left = await mapBounds(page);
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
    expect(await mapBounds(page)).toBe(left);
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

    const names = map.locator('.maplibregl-popup button');
    await expect(names).toHaveCount(spot!.names);
    const name = (await names.first().textContent())!;
    await names.first().tap();

    const card = page.getByTestId('pin-card');
    await expect(card).toContainText(name, { timeout: UI_SHELL_TIMEOUT_MS });
    await expect(card.getByRole('link', { name: 'See more' })).toBeVisible();
    await expect(map).toBeVisible();
  });
});

test.describe('a pin click past a short first page at 1280px', () => {
  test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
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

  // A person who clicks a pin wants its card, also when the map was saved before
  // the last data update. The update gives every result a new id, so the click
  // on such a pin did nothing.
  test('finds the card of a pin that was saved before a data update', async ({
    page,
  }) => {
    const served = await serveShortFirstPage(page, { savedPins: true });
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
  });
});
