import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * A computer shows a pin's card on hover, keeps it while the mouse is on the pin or the card,
 * and closes it at once when the mouse leaves both (d2612-9984).
 */

const tenant = getCurrentTenant();

test('at 1280 a hovered pin shows its card until the mouse leaves both', async ({
  page,
}) => {
  test.skip(!tenant.areaSearch, 'v2 tenants only');
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(url.href);
  const pin = page.getByTestId('map-point').first();
  await expect(pin).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  const card = page.getByTestId('pin-card');

  await expect(async () => {
    await page.mouse.move(0, 0);
    await pin.hover({ force: true });
    await expect(card).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  await card.hover();
  await page.waitForTimeout(800);
  await expect(card).toBeVisible();

  await page.mouse.move(5, 5);
  await expect(card).toHaveCount(0);
});

async function openPinsPage(page: Page) {
  test.skip(!tenant.areaSearch, 'v2 tenants only');
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(url.href);
  const pins = page.getByTestId('map-point');
  await expect(pins.first()).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  return pins;
}

async function hoverPin(page: Page, pin: Locator) {
  const card = page.getByTestId('pin-card');
  await expect(async () => {
    await page.mouse.move(0, 0);
    await pin.hover({ force: true });
    await expect(card).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  return card;
}

const afterOneFrame = (page: Page) =>
  page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );

test('at 1280 a hovered pin card is gone one frame after the mouse leaves the pin', async ({
  page,
}) => {
  const pins = await openPinsPage(page);
  const card = await hoverPin(page, pins.first());

  await page.mouse.move(5, 5);
  await afterOneFrame(page);
  expect(await card.count()).toBe(0);
});

test('at 1280 the mouse can go straight from the pin to the link in its card', async ({
  page,
}) => {
  const pins = await openPinsPage(page);
  const card = await hoverPin(page, pins.first());
  const link = card.getByRole('link').first();
  await expect(link).toBeVisible();
  const box = (await link.boundingBox())!;

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
    steps: 4,
  });
  await afterOneFrame(page);
  await expect(card).toBeVisible();
  await expect(link).toBeVisible();
  expect(await link.evaluate((element) => element.matches(':hover'))).toBe(
    true,
  );
});

test('at 1280 moving from one pin to another leaves one card, next to the second pin', async ({
  page,
}) => {
  const pins = await openPinsPage(page);
  test.skip((await pins.count()) < 2, 'needs two pins');
  await hoverPin(page, pins.first());

  const second = pins.nth(1);
  const card = await hoverPin(page, second);
  await afterOneFrame(page);
  await expect(card).toHaveCount(1);
  const pinBox = (await second.boundingBox())!;
  const cardBox = (await card.boundingBox())!;
  const reach = Math.hypot(
    cardBox.x + cardBox.width / 2 - (pinBox.x + pinBox.width / 2),
    cardBox.y + cardBox.height / 2 - (pinBox.y + pinBox.height / 2),
  );
  expect(reach).toBeLessThan(cardBox.width + cardBox.height);
});
