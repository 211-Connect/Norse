import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  clickMapPoint,
  dragSearchMap,
  expect,
  findBareMapSpot,
  getSearchMap,
  getSearchMapView,
  isPlaceInMapView,
  LOCALE,
  test,
  waitForMapPinsLoaded,
  waitForSearchResultsSettled,
} from './helpers';
import { ASYNC_UI_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * The v2 results page links its list and its map: a click on a pin picks its
 * card, and hovering or focusing a card shows its pin.
 */

const tenant = getCurrentTenant();

function searchUrl(): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  return url.href;
}

const cards = (page: Page) => page.locator('[data-search-result] [id]:visible');
const pins = (page: Page) =>
  getSearchMap(page).locator('[data-testid="map-point"]');

const CAMERA_MOVE_MS = 3000;

async function openResults(page: Page) {
  await page.goto(searchUrl());
  await waitForSearchResultsSettled(page);
  await waitForMapPinsLoaded(page);
  await expect(pins(page).first()).toBeAttached({
    timeout: UI_SHELL_TIMEOUT_MS,
  });
}

async function waitForPinToRest(page: Page, pin: Locator) {
  let last = '';
  await expect
    .poll(
      async () => {
        const now = JSON.stringify(await pin.boundingBox());
        const settled = now === last;
        last = now;
        await page.waitForTimeout(400);
        return settled;
      },
      { timeout: ASYNC_UI_TIMEOUT_MS },
    )
    .toBe(true);
}

async function clickPin(page: Page, pin: Locator) {
  await waitForPinToRest(page, pin);
  await clickMapPoint(page, pin);
}

async function logScrollBehaviors(page: Page) {
  await page.evaluate(() => {
    const calls: string[] = [];
    (window as any).__scrolls = calls;
    for (const name of ['scrollIntoView', 'scrollTo'] as const) {
      const proto = Element.prototype as any;
      const original = proto[name];
      proto[name] = function (arg: unknown, ...rest: unknown[]) {
        const behavior =
          typeof arg === 'object' && arg
            ? ((arg as ScrollToOptions).behavior ?? 'auto')
            : 'auto';
        calls.push(`${name}:${behavior}`);
        return original.call(this, arg, ...rest);
      };
    }
  });
}

async function pinCardId(page: Page, pin: Locator) {
  const label = await pin.getAttribute('aria-label');
  return label;
}

async function pinOnScreen(page: Page, list: Locator, from = 0) {
  const count = await list.count();
  for (let step = 0; step < count; step++) {
    const pin = list.nth((from + step) % count);
    const box = await pin.boundingBox();
    if (!box) continue;
    const onCanvas = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.tagName === 'CANVAS',
      [box.x + box.width / 2, box.y + box.height / 2],
    );
    if (onCanvas) return pin;
  }
  throw new Error('No pin is on screen');
}

async function primaryColor(page: Page) {
  return page.evaluate(() => {
    const probe = document.createElement('i');
    probe.style.color = 'hsl(var(--primary))';
    document.body.append(probe);
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  });
}

async function outlineColor(card: Locator) {
  return card.evaluate((el) => getComputedStyle(el).outlineColor);
}

test.describe('v2 results: map pin and result card', () => {
  test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');

  test('a click on a pin scrolls the list quickly and outlines its card in the tenant colour', async ({
    page,
  }) => {
    await openResults(page);
    await logScrollBehaviors(page);
    const pin = await pinOnScreen(page, pins(page), 6);
    await clickPin(page, pin);

    const picked = page.locator('[data-map-link="picked"]');
    await expect(picked).toHaveCount(1, { timeout: ASYNC_UI_TIMEOUT_MS });
    await expect(picked).toBeInViewport();
    expect(await outlineColor(picked)).toBe(await primaryColor(page));
    const calls = await page.evaluate(() => (window as any).__scrolls);
    expect(calls.some((c: string) => c.endsWith(':smooth'))).toBe(false);

    await clickPin(page, pins(page).nth(0));
    await expect(picked).toHaveCount(1);
    await expect(picked).toHaveAttribute('id', /.+/);
  });

  test('a click on a pin opens no popup and only scrolls to its card', async ({
    page,
  }) => {
    await openResults(page);
    const map = getSearchMap(page);
    await clickPin(page, pins(page).nth(1));

    await expect(page.locator('[data-map-link="picked"]')).toHaveCount(1, {
      timeout: ASYNC_UI_TIMEOUT_MS,
    });
    await expect(map.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByTestId('map-popup')).toHaveCount(0);
    await expect(page.getByTestId('map-site-popup')).toHaveCount(0);
  });

  test('hovering a pin lists each service name, one under the other', async ({
    page,
  }) => {
    await openResults(page);
    const shared = getSearchMap(page).locator(
      '[data-testid="map-point"]:not([data-resources="1"])',
    );
    test.skip((await shared.count()) === 0, 'No shared address in this search');
    await waitForPinToRest(page, shared.first());
    const pin = await pinOnScreen(page, shared);
    const resources = Number(await pin.getAttribute('data-resources'));

    const box = (await pin.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2 - 3, box.y + box.height / 2);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
      steps: 5,
    });
    const label = page.locator('.maplibregl-popup-content');
    await expect(label).toBeVisible({ timeout: ASYNC_UI_TIMEOUT_MS });
    const lines = (await label.innerText()).split('\n').filter(Boolean);
    expect(lines.length).toBe(resources);
  });

  test('a shared address shows its count at the fit zoom, without hover', async ({
    page,
  }) => {
    await openResults(page);
    const map = getSearchMap(page);
    const shared = map.locator(
      '[data-testid="map-point"]:not([data-resources="1"])',
    );
    test.skip((await shared.count()) === 0, 'No shared address in this search');
    await expect
      .poll(async () => Number(await map.getAttribute('data-shown-counts')), {
        timeout: ASYNC_UI_TIMEOUT_MS,
      })
      .toBeGreaterThan(0);
  });

  test('with reduced motion the list jumps', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openResults(page);
    await logScrollBehaviors(page);
    await clickPin(page, await pinOnScreen(page, pins(page), 6));
    await expect(page.locator('[data-map-link="picked"]')).toHaveCount(1, {
      timeout: ASYNC_UI_TIMEOUT_MS,
    });
    const calls = await page.evaluate(() => (window as any).__scrolls);
    expect(calls.some((c: string) => c.endsWith(':smooth'))).toBe(false);
  });

  test('hovering a card highlights its pin without a popup and without panning', async ({
    page,
  }) => {
    await openResults(page);
    const map = getSearchMap(page);
    const card = cards(page).nth(3);
    await card.scrollIntoViewIfNeeded();
    await waitForPinToRest(page, pins(page).first());
    const before = await pins(page).first().boundingBox();

    await card.hover();
    await expect(map).toHaveAttribute('data-linked-place', /.+/);
    await expect(map.getByRole('dialog')).toHaveCount(0);
    expect(await pins(page).first().boundingBox()).toEqual(before);

    await page.mouse.move(2, 2);
    await expect(map).not.toHaveAttribute('data-linked-place', /.+/);
    await expect(map.getByRole('dialog')).toHaveCount(0);
  });

  test('keyboard focus on a card shows its pin, and leaving removes it', async ({
    page,
  }) => {
    await openResults(page);
    const map = getSearchMap(page);
    const card = cards(page).nth(1);
    await card.getByRole('link').first().focus();
    await expect(map).toHaveAttribute('data-linked-place', /.+/);

    await page.locator('body').focus();
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await expect(map).not.toHaveAttribute('data-linked-place', /.+/);
  });

  test('hovering a card never moves the map', async ({ page }) => {
    await openResults(page);
    const map = getSearchMap(page);
    await expect(map).toHaveAttribute('data-map-center', /.+/);
    const view = async () =>
      `${await map.getAttribute('data-map-center')} ${await map.getAttribute('data-map-zoom')}`;
    const first = await view();
    for (let i = 0; i < 6; i++) {
      await cards(page).nth(i).scrollIntoViewIfNeeded();
      await cards(page).nth(i).hover();
      await page.waitForTimeout(CAMERA_MOVE_MS);
      expect(await view()).toBe(first);
    }
  });
});

test.describe('v2 map and cards: hover, click, bare map (walk 4)', () => {
  test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');

  const SEARCHED = [-122.3321, 47.6062];
  const bubble = (page: Page) => page.getByTestId('location-bubble');
  const linkedPlace = async (page: Page) =>
    ((await getSearchMap(page).getAttribute('data-linked-place')) ?? '')
      .split(',')
      .map(Number);
  const description = (card: Locator) => card.getByTestId('card-description');

  async function restingView(page: Page) {
    let last = '';
    await expect
      .poll(
        async () => {
          const now = await getSearchMapView(page);
          const isSettled = now === last;
          last = now;
          await page.waitForTimeout(500);
          return isSettled;
        },
        { timeout: ASYNC_UI_TIMEOUT_MS },
      )
      .toBe(true);
    return last;
  }

  async function dragPinOutOfView(page: Page, card: Locator) {
    await description(card).hover();
    await expect.poll(async () => (await linkedPlace(page)).length).toBe(2);
    const place = await linkedPlace(page);
    await page.mouse.move(2, 2);
    await expect(async () => {
      await dragSearchMap(page, 250, 200);
      await restingView(page);
      expect(await isPlaceInMapView(page, place)).toBe(false);
    }).toPass({ timeout: ASYNC_UI_TIMEOUT_MS });
    return place;
  }

  test('4.7 hover lights one card, never moves the map, also for a pin out of view; a fast scroll neither', async ({
    page,
  }) => {
    await openResults(page);
    const card = cards(page).nth(2);
    await dragPinOutOfView(page, card);
    const view = await restingView(page);

    await description(card).hover();
    await expect(page.locator('[data-map-link]')).toHaveCount(1);
    await page.waitForTimeout(CAMERA_MOVE_MS);
    expect(await getSearchMapView(page)).toBe(view);

    for (let turn = 0; turn < 15; turn++) await page.mouse.wheel(0, 500);
    await page.waitForTimeout(CAMERA_MOVE_MS);
    expect(await getSearchMapView(page)).toBe(view);

    await page.mouse.move(2, 2);
    await expect(page.locator('[data-map-link]')).toHaveCount(0);
  });

  test('4.8 a card click brings its pin and the searched place into view; a click off brings the map back', async ({
    page,
  }) => {
    await openResults(page);
    const card = cards(page).nth(2);
    const place = await dragPinOutOfView(page, card);
    const before = await restingView(page);

    await description(card).click();
    for (const [name, spot] of [
      ['clicked pin', place],
      ['searched place', SEARCHED],
    ] as const) {
      await expect
        .poll(() => isPlaceInMapView(page, [...spot]), {
          message: `${name} in view`,
          timeout: ASYNC_UI_TIMEOUT_MS,
        })
        .toBe(true);
    }
    await restingView(page);

    await page.getByTestId('results-bar').click({ position: { x: 2, y: 2 } });
    await expect
      .poll(() => getSearchMapView(page), { timeout: ASYNC_UI_TIMEOUT_MS })
      .toBe(before);
  });

  test('4.11 a click on bare map offers "add your location"; moving the map takes it away; taking it sets the place', async ({
    page,
  }) => {
    await openResults(page);
    await restingView(page);
    const offer = async () => {
      const spot = await findBareMapSpot(page);
      await page.mouse.click(spot.x, spot.y);
      await expect(bubble(page)).toHaveCount(1);
      return spot;
    };

    await offer();
    await dragSearchMap(page, 60, 40);
    await expect(bubble(page)).toHaveCount(0);

    await restingView(page);
    const spot = await offer();
    await page.mouse.move(spot.x, spot.y + 30);
    await page.mouse.wheel(0, -400);
    await expect(bubble(page)).toHaveCount(0);

    await restingView(page);
    await page.getByRole('button', { name: 'Zoom out' }).click();
    await restingView(page);
    await offer();
    await offer();
    const coords = new URL(page.url()).searchParams.get('coords');
    await bubble(page).click();
    await expect
      .poll(() => new URL(page.url()).searchParams.get('coords'), {
        timeout: ASYNC_UI_TIMEOUT_MS,
      })
      .not.toBe(coords);
  });

  test('4.10 a card click away from the first view offers Recenter, and Recenter goes back to the first view', async ({
    page,
  }) => {
    await openResults(page);
    await expect
      .poll(() => getSearchMapView(page), { timeout: ASYNC_UI_TIMEOUT_MS })
      .not.toMatch(/^0\.0+ 0\.0+/);
    const first = await restingView(page);
    const card = cards(page).nth(2);
    await dragPinOutOfView(page, card);
    await description(card).click();
    await restingView(page);
    const recenter = page.getByTestId('map-recenter');
    await expect(recenter).toBeVisible();
    await recenter.click();
    await expect(recenter).toBeHidden();
    await expect
      .poll(() => getSearchMapView(page), { timeout: ASYNC_UI_TIMEOUT_MS })
      .toBe(first);
  });

  test('4.12 a click just beside a pin opens the pin, not "add your location"', async ({
    page,
  }) => {
    await openResults(page);
    await restingView(page);
    const pin = await pinOnScreen(page, pins(page), 0);
    const box = (await pin.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2 + 6, box.y + box.height / 2);
    await expect(page.locator('[data-map-link="picked"]')).toHaveCount(1, {
      timeout: ASYNC_UI_TIMEOUT_MS,
    });
    await expect(bubble(page)).toHaveCount(0);
  });

  test('4.17 an extra site of a card lights its own pin and the map stays still', async ({
    page,
  }) => {
    await openResults(page);
    const card = cards(page)
      .filter({ has: page.getByTestId('fold-locations') })
      .first();
    await card.getByTestId('fold-locations').getByRole('button').click();
    const site = page.getByTestId('fold-row').filter({ visible: true }).last();
    await description(card).hover();
    await expect.poll(async () => (await linkedPlace(page)).length).toBe(2);
    const main = String(await linkedPlace(page));
    const view = await restingView(page);

    await site.hover();
    await expect
      .poll(async () => String(await linkedPlace(page)))
      .not.toBe(main);
    await page.waitForTimeout(CAMERA_MOVE_MS);
    expect(await getSearchMapView(page)).toBe(view);
  });
});
