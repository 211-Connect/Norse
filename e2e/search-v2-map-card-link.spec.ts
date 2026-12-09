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
const GOLD = 'rgb(161, 98, 7)';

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

async function openResults(page: Page) {
  await page.goto(searchUrl());
  await waitForSearchResultsSettled(page);
  await waitForMapPinsLoaded(page);
  await expect(pins(page).first()).toBeAttached({
    timeout: UI_SHELL_TIMEOUT_MS,
  });
}

async function clickPin(page: Page, pin: Locator) {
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

async function outlineColor(card: Locator) {
  return card.evaluate((el) => getComputedStyle(el).outlineColor);
}

test.describe('v2 results: map pin and result card', () => {
  test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');

  test('a click on a pin scrolls the list smoothly and outlines its card in gold', async ({
    page,
  }) => {
    await openResults(page);
    await logScrollBehaviors(page);
    const count = await pins(page).count();
    const pin = pins(page).nth(Math.min(count - 1, 6));
    await clickPin(page, pin);

    const picked = page.locator('[data-map-link="picked"]');
    await expect(picked).toHaveCount(1, { timeout: ASYNC_UI_TIMEOUT_MS });
    await expect(picked).toBeInViewport();
    expect(await outlineColor(picked)).toBe(GOLD);
    const calls = await page.evaluate(() => (window as any).__scrolls);
    expect(calls.some((c: string) => c.endsWith(':smooth'))).toBe(true);

    await clickPin(page, pins(page).nth(0));
    await expect(picked).toHaveCount(1);
    await expect(picked).toHaveAttribute('id', /.+/);
  });

  test('with reduced motion the list jumps', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openResults(page);
    await logScrollBehaviors(page);
    const count = await pins(page).count();
    await clickPin(page, pins(page).nth(Math.min(count - 1, 6)));
    await expect(page.locator('[data-map-link="picked"]')).toHaveCount(1, {
      timeout: ASYNC_UI_TIMEOUT_MS,
    });
    const calls = await page.evaluate(() => (window as any).__scrolls);
    expect(calls.some((c: string) => c.endsWith(':smooth'))).toBe(false);
  });

  test('hovering a card opens its pin popup and highlights the pin without panning', async ({
    page,
  }) => {
    await openResults(page);
    const map = getSearchMap(page);
    const card = cards(page).nth(2);
    await card.scrollIntoViewIfNeeded();
    const before = await pins(page).first().boundingBox();

    await card.hover();
    await expect(map).toHaveAttribute('data-linked-place', /.+/);
    await expect(map.getByRole('dialog')).toBeVisible();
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
    await expect(map.getByRole('dialog')).toBeVisible();

    await page.locator('body').focus();
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await expect(map).not.toHaveAttribute('data-linked-place', /.+/);
  });
});
