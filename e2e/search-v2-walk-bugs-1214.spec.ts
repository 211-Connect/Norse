import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  getCurrentTenant,
  hasFacetsForCurrentTenant,
} from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * Walk bugs 12-14: the focused search box pushed the page down, a filter tick
 * remounted the page, and the phone map was rebuilt on each List to Map.
 * Skips for tenants without v2.
 */

const tenant = getCurrentTenant();
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };
const HIDDEN_ROW = 8;
const PAGE_MARGIN = { x: 3, y: 700 };
const SHOW_ALL_PAST_HIDDEN_ROW = /^show all \((9|\d{2,})\)/i;

async function openResults(page: Page) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('coords', '-122.33,47.60');
  url.searchParams.set('distance', '10');
  await page.goto(url.href, { waitUntil: 'networkidle' });
  test.skip(
    !(await page.getByTestId('search-inline-input').isVisible()),
    'tenant has no v2 search',
  );
}

async function top(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('element has no box');
  return Math.round(box.y);
}

test.describe('v2 search box focus at 390px', () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

  // A phone user who taps away from the search box wants the results where they were.
  test('a tap away puts the results back where they were before focus', async ({
    page,
  }) => {
    await openResults(page);
    const input = page.getByTestId('search-inline-input');
    const below = page.locator('[data-search-result] [id]').first();
    await expect(below).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    const before = await top(below);

    await input.tap();
    await expect(input).toBeFocused();
    await expect
      .poll(async () => (await input.boundingBox())!.height, {
        message: 'the focused search box grows',
      })
      .toBeGreaterThan(36);

    await page.touchscreen.tap(PAGE_MARGIN.x, PAGE_MARGIN.y);
    await expect(input).not.toBeFocused();
    await expect
      .poll(() => top(below), { message: 'the results return to their place' })
      .toBe(before);
  });
});

for (const viewport of [DESKTOP, PHONE]) {
  test.describe(`v2 filter Show all at ${viewport.width}px`, () => {
    test.use({ viewport });

    // A person picking a filter far down a long list wants the list to stay open after the tick.
    test('stays open after a tick', async ({ page }) => {
      test.skip(
        !hasFacetsForCurrentTenant(),
        'No filters configured for this tenant',
      );
      await openResults(page);
      await page.getByTestId('toolbar-filter').click();
      const panel = page.getByRole('dialog', { name: /filters/i });
      await expect(panel).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
      const group = panel
        .locator('fieldset', {
          has: page.getByRole('button', { name: SHOW_ALL_PAST_HIDDEN_ROW }),
        })
        .first();
      const heading = await group.locator('legend').textContent();
      const under = panel.locator('fieldset', {
        has: page.locator('legend', { hasText: heading! }),
      });
      await under.getByRole('button', { name: /^show all \(/i }).click();
      const row = under.getByRole('checkbox').nth(HIDDEN_ROW);
      const before = page.url();
      const filtered = page.waitForResponse(/\/api\/v2-search\?/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await row.click();
      await expect(page).not.toHaveURL(before, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await (await filtered).finished();

      await expect(
        under.getByRole('button', { name: /^show less/i }),
      ).toHaveAttribute('aria-expanded', 'true');
      await expect(
        under.getByRole('checkbox', { checked: true }),
      ).toBeVisible();
    });
  });
}

test.describe('v2 phone map view', () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test('keeps the same map and view after List', async ({ page }) => {
    await openResults(page);
    const toggle = page.getByTestId('results-view-toggle');
    const map = page.locator('.maplibregl-map');
    const view = page.locator('[data-map-bounds]');

    await toggle.getByRole('button', { name: 'Map' }).click();
    await expect(view).toHaveAttribute('data-map-bounds', /,/, {
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await page.waitForTimeout(1500);
    const framed = await view.getAttribute('data-map-bounds');
    await page.mouse.move(200, 500);
    await page.mouse.down();
    await page.mouse.move(120, 420, { steps: 8 });
    await page.mouse.up();
    await expect(view).not.toHaveAttribute('data-map-bounds', framed!);
    await page.waitForTimeout(1000);
    const panned = await view.getAttribute('data-map-bounds');
    await map.evaluate((el) => el.setAttribute('data-same-map', ''));

    await toggle.getByRole('button', { name: 'List' }).click();
    await expect(map).toBeHidden();
    await toggle.getByRole('button', { name: 'Map' }).click();
    await expect(map).toBeVisible();
    await page.waitForTimeout(1500);

    await expect(map).toHaveAttribute('data-same-map', '');
    expect(await view.getAttribute('data-map-bounds')).toBe(panned);
  });
});
