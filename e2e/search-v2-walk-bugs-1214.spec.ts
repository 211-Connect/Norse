import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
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

for (const viewport of [PHONE, DESKTOP]) {
  const phone = viewport === PHONE;
  test.describe(`v2 search box focus at ${viewport.width}px`, () => {
    test.use({ viewport, hasTouch: phone, isMobile: phone });

    test('focus shows the search box and the answer chips', async ({
      page,
    }) => {
      await openResults(page);
      const input = page.getByTestId('search-inline-input');
      const chips = page
        .locator('[data-question]')
        .filter({ visible: true })
        .first()
        .getByRole('button')
        .first();
      await expect(chips).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });

      // Lucas d2612-1812: on a phone the page may shift when the box takes
      // focus. The box and the chips must stay on screen.
      await (phone ? input.tap() : input.click());
      await expect(input).toBeFocused();
      await expect(input).toBeInViewport();
      await expect(chips).toBeVisible();

      await input.blur();
      await expect(input).toBeVisible();
      await expect(chips).toBeVisible();
    });
  });
}

for (const viewport of [DESKTOP, PHONE]) {
  test.describe(`v2 filter Show all at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('stays open after a tick', async ({ page }) => {
      await openResults(page);
      await page.getByTestId('toolbar-filter').click();
      const panel = page.getByRole('dialog', { name: /filters/i });
      await expect(panel).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
      const group = panel
        .locator('fieldset', {
          has: page.getByRole('button', { name: /^show all \(/i }),
        })
        .first();
      const heading = await group.locator('legend').textContent();
      const under = panel.locator('fieldset', {
        has: page.locator('legend', { hasText: heading! }),
      });
      await under.getByRole('button', { name: /^show all \(/i }).click();
      const row = under.getByRole('checkbox').nth(HIDDEN_ROW);
      const before = page.url();
      await row.click();
      await expect(page).not.toHaveURL(before, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await page.waitForLoadState('networkidle');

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
