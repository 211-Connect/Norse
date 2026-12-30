import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  clickMapPoint,
  expect,
  getSearchMap,
  LOCALE,
  siteTown,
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
  const { location, coords } = siteTown();
  url.searchParams.set('location', location);
  url.searchParams.set('coords', coords);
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

  test('hovering a shared pin opens its card with every service', async ({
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
    const card = page.getByTestId('pin-card');
    await expect(card).toBeVisible({ timeout: ASYNC_UI_TIMEOUT_MS });
    await expect(page.getByTestId('pin-pager-label')).toContainText(
      String(resources),
    );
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

const MAP_STYLE_URL = '**/styles/default.json*';

test.describe('v2 results: map after a retry', () => {
  test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');

  test('a click on a pin still picks its card', async ({ page }) => {
    await page.route(MAP_STYLE_URL, (route) => route.abort());
    await page.goto(searchUrl());
    const retry = page.getByTestId('map-retry').filter({ visible: true });
    await expect(retry).toBeVisible({ timeout: ASYNC_UI_TIMEOUT_MS });

    await page.unroute(MAP_STYLE_URL);
    await retry.click();
    await waitForSearchResultsSettled(page);
    await waitForMapPinsLoaded(page);
    await clickPin(page, await pinOnScreen(page, pins(page), 6));

    await expect(page.locator('[data-map-link="picked"]')).toHaveCount(1, {
      timeout: ASYNC_UI_TIMEOUT_MS,
    });
  });
});
