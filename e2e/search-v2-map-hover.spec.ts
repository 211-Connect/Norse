import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, getSearchMap, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * Walk bug 12-14: the map zoomed back each time the pointer crossed the gap
 * between two result cards. Skips for tenants without v2.
 */

const tenant = getCurrentTenant();
const CAMERA_SETTLE_MS = 1500;

async function openResults(page: Page) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('coords', '-122.33,47.60');
  url.searchParams.set('sort', 'distance');
  await page.goto(url.href, { waitUntil: 'networkidle' });
  test.skip(
    !(await page.getByTestId('search-inline-input').isVisible()),
    'tenant has no v2 search',
  );
}

/** Map bounds at about 10 m, so float drift from an ease is not a move. */
async function bounds(page: Page) {
  const raw = await getSearchMap(page).getAttribute('data-map-bounds');
  return raw!
    .split(',')
    .map((value) => Number(value).toFixed(4))
    .join();
}

test.describe('v2 map while the pointer moves down the list', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('stays put between cards and returns when the pointer leaves', async ({
    page,
  }) => {
    await openResults(page);
    const view = getSearchMap(page);
    await expect(view).toHaveAttribute('data-map-bounds', /,/, {
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await page.waitForTimeout(CAMERA_SETTLE_MS * 2);
    const framed = await bounds(page);
    const cards = page.locator('[data-search-result] [id]');
    await expect(cards.first()).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });

    let moved = framed;
    let index = 0;
    for (; index < (await cards.count()) && moved === framed; index += 1) {
      await cards.nth(index).scrollIntoViewIfNeeded();
      await cards.nth(index).hover();
      await page.waitForTimeout(CAMERA_SETTLE_MS);
      moved = await bounds(page);
    }
    expect(moved, 'a card with a pin outside the frame').not.toBe(framed);

    const card = await cards.nth(index - 1).boundingBox();
    await page.mouse.move(card!.x + card!.width / 2, card!.y - 4);
    await page.waitForTimeout(CAMERA_SETTLE_MS);
    expect(await bounds(page)).toBe(moved);

    await page.mouse.move(1200, 450);
    await expect
      .poll(() => bounds(page), { timeout: UI_SHELL_TIMEOUT_MS })
      .toBe(framed);
  });
});
