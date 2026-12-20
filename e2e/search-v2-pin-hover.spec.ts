import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** A computer shows a pin's card on hover and keeps it while the mouse is in it. */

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
