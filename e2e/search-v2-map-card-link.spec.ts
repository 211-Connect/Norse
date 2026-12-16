import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  clickMapPoint,
  expect,
  getSearchMap,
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

  test('hovering a card whose pin is off the map widens the map, and leaving restores the exact view', async ({
    page,
  }) => {
    test.slow();
    await openResults(page);
    const map = getSearchMap(page);
    const view = async () => ({
      center: await map.getAttribute('data-map-center'),
      zoom: Number(await map.getAttribute('data-map-zoom')),
    });
    const expectView = (
      actual: Awaited<ReturnType<typeof view>>,
      expected: typeof actual,
    ) => {
      const [lng0, lat0] = expected.center!.split(',').map(Number);
      const [lng1, lat1] = actual.center!.split(',').map(Number);
      expect(Math.abs(lng1 - lng0)).toBeLessThan(1e-9);
      expect(Math.abs(lat1 - lat0)).toBeLessThan(1e-9);
      expect(Math.abs(actual.zoom - expected.zoom)).toBeLessThan(1e-9);
    };
    const zoomIn = page.getByRole('button', { name: 'Zoom in' });
    await expect(map).toHaveAttribute('data-map-center', /.+/);
    await zoomIn.click();
    await zoomIn.click();
    await zoomIn.click();
    let last = '';
    await expect
      .poll(async () => {
        const now = JSON.stringify(await view());
        const settled = now === last;
        last = now;
        await page.waitForTimeout(500);
        return settled;
      })
      .toBe(true);
    const first = await view();
    const box = (await map.boundingBox())!;

    const total = await cards(page).count();
    let widened = 0;
    let stayed = 0;
    for (let i = 0; i < Math.min(total, 14); i++) {
      const card = cards(page).nth(i);
      await card.scrollIntoViewIfNeeded();
      await card.hover();
      await page.mouse.move(5, 5);
      await card.hover();
      await expect(map).toHaveAttribute('data-linked-place', /.+/);
      await page.waitForTimeout(CAMERA_MOVE_MS);
      const during = await view();
      if (during.zoom < first.zoom - 0.01) {
        widened++;
        const [lng0, lat0] = first.center!.split(',').map(Number);
        const [lng1, lat1] = during.center!.split(',').map(Number);
        const place = await map.getAttribute('data-linked-place');
        const [pinLng, pinLat] = place!.split(',').map(Number);
        const scale = 512 * 2 ** during.zoom;
        const mercatorY = (lat: number) =>
          Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
        const dx = ((pinLng - lng1) / 360) * scale;
        const dy =
          ((mercatorY(lat1) - mercatorY(pinLat)) / (2 * Math.PI)) * scale;
        expect(Math.abs(dx)).toBeLessThan(box.width / 2);
        expect(Math.abs(dy)).toBeLessThan(box.height / 2);
        const originDx = ((lng0 - lng1) / 360) * scale;
        const originDy =
          ((mercatorY(lat1) - mercatorY(lat0)) / (2 * Math.PI)) * scale;
        expect(Math.abs(originDx)).toBeLessThan(box.width / 2);
        expect(Math.abs(originDy)).toBeLessThan(box.height / 2);
      } else {
        stayed++;
        expectView(during, first);
      }
      await page.mouse.move(2, 2);
      await expect(map).not.toHaveAttribute('data-linked-place', /.+/);
      await page.waitForTimeout(CAMERA_MOVE_MS);
      expectView(await view(), first);
    }
    expect(widened).toBeGreaterThan(0);
    expect(stayed).toBeGreaterThan(0);
  });
});
