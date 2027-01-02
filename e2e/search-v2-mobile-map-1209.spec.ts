import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * Walk notes 12-09 (mobile map view): at 390 the map view shows only the map,
 * the search bar, Use my location and the List control. Skips for tenants
 * without v2.
 */

const tenant = getCurrentTenant();

const PHONE_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

function resultsUrl(): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('coords', '-122.33,47.60');
  url.searchParams.set('distance', '10');
  return url.href;
}

async function openMapView(page: Page) {
  await page.goto(resultsUrl(), { waitUntil: 'domcontentloaded' });
  const toggle = page.getByTestId('results-view-toggle');
  test.skip(
    !(await toggle
      .waitFor({ timeout: UI_SHELL_TIMEOUT_MS })
      .then(() => true)
      .catch(() => false)),
    'tenant has no v2 search results at this width',
  );
  await expect(async () => {
    await toggle.getByRole('button', { name: 'Map' }).click();
    await expect(page.getByTestId('search-map')).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
}

async function isSeen(page: Page, selector: string): Promise<boolean> {
  return page.evaluate((query) => {
    const element = document.querySelector(query);
    if (!element) return false;
    const box = element.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
    const top = document.elementFromPoint(x, y);
    return top !== null && element.contains(top);
  }, selector);
}

test.describe('v2 mobile map view at 390px', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    userAgent: PHONE_USER_AGENT,
    isMobile: true,
    hasTouch: true,
  });

  test('shows only the map, the search bar, Use my location and List', async ({
    page,
  }) => {
    await openMapView(page);
    await expect(page.getByTestId('map-search-bar')).toBeVisible();
    await expect(
      page.getByRole('button', { name: /use my location/i }),
    ).toBeVisible();
    await expect(
      page.getByTestId('results-view-toggle').getByRole('button', {
        name: 'List',
      }),
    ).toBeVisible();
    expect(await isSeen(page, '#app-header')).toBe(false);
    expect(await isSeen(page, 'footer')).toBe(false);
    await expect(page.getByTestId('search-refine-question')).toBeHidden();
    await expect(
      page.getByTestId('map-search-bar').getByTestId('search-inline-input'),
    ).toBeVisible();
  });

  test('the page does not scroll', async ({ page }) => {
    await openMapView(page);
    const scrolled = await page.evaluate(() => {
      window.scrollTo(0, 500);
      return {
        y: window.scrollY,
        extra: document.documentElement.scrollHeight - window.innerHeight,
      };
    });
    expect(scrolled.y).toBe(0);
    expect(scrolled.extra).toBeLessThanOrEqual(0);
  });

  test('the map fills the screen under the search bar', async ({ page }) => {
    await openMapView(page);
    const map = await page.getByTestId('search-map').boundingBox();
    expect(map?.y).toBeLessThanOrEqual(0);
    expect(map?.height).toBeGreaterThanOrEqual(844);
  });

  test('List returns to the results', async ({ page }) => {
    await openMapView(page);
    await page
      .getByTestId('results-view-toggle')
      .getByRole('button', { name: 'List' })
      .click();
    await expect(page.getByTestId('resource-link').first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(page.locator('#app-header')).toBeVisible();
  });

  test('the search bar takes typed words on the map', async ({ page }) => {
    await openMapView(page);
    await page.getByTestId('map-search-bar').click();
    await expect(page.getByTestId('search-inline-input')).toBeFocused();
  });
});

test.describe('v2 results at 1280px', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('keeps the header, the list and the map', async ({ page }) => {
    await page.goto(resultsUrl(), { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('resource-link').first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(page.locator('#app-header')).toBeVisible();
    await expect(page.getByTestId('search-map')).toBeVisible();
    await expect(page.getByTestId('map-search-bar')).toHaveCount(0);
  });
});
