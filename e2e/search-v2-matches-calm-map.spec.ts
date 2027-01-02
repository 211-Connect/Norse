import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  getSearchMap,
  LOCALE,
  siteTown,
  test,
  waitForMapPinsLoaded,
  waitForSearchResultsSettled,
} from './helpers';
import { ASYNC_UI_TIMEOUT_MS } from './timeouts';

const tenant = getCurrentTenant();
const WIDTHS = [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
];
const SCROLLED_CARDS = 20;
const LONGER_THAN_REST_MS = 1500;

async function openResults(page: Page) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('query_type', 'text');
  const { location, coords } = siteTown();
  url.searchParams.set('location', location);
  url.searchParams.set('coords', coords);
  url.searchParams.set('relevance_cutoff', 'loose');
  await page.goto(url.href);
  await waitForSearchResultsSettled(page);
}

const cards = (page: Page) => page.locator('[data-search-result] [id]:visible');

const cardAddresses = (page: Page) =>
  cards(page)
    .locator('[data-component-id="address"]')
    .filter({ hasText: /\d\s*mi\b/ });

const results = (page: Page) => page.locator('[data-search-result]');

async function matchesNumber(page: Page) {
  const text = await page
    .locator('[data-testid="matches-select"]:visible')
    .innerText();
  return Number(/[·:]\s*([\d,]+)/.exec(text)?.[1].replaceAll(',', ''));
}

async function watchMapMoves(page: Page) {
  await getSearchMap(page).evaluate((root) => {
    const map = root.matches('[data-map-center]')
      ? root
      : root.querySelector('[data-map-center]')!;
    (window as any).__moves = 0;
    new MutationObserver((records) => {
      for (const record of records) {
        const now = map.getAttribute(record.attributeName!);
        if (now !== record.oldValue) (window as any).__moves += 1;
      }
    }).observe(map, {
      attributeFilter: ['data-map-center'],
      attributeOldValue: true,
    });
  });
}

const moves = (page: Page) =>
  page.evaluate(() => (window as any).__moves as number);

async function openMappedResults(page: Page) {
  await page.setViewportSize(WIDTHS[1]);
  await openResults(page);
  await waitForMapPinsLoaded(page);
  await page.waitForTimeout(LONGER_THAN_REST_MS);
  await watchMapMoves(page);
}

test.describe('v2 results: Matches count and calm map', () => {
  test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');

  for (const size of WIDTHS) {
    // A person wants to know how many services match, not how many the page has loaded so far.
    test(`Matches shows the total, and scrolling keeps it, at ${size.width}`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await openResults(page);
      await expect
        .poll(() => matchesNumber(page), { timeout: ASYNC_UI_TIMEOUT_MS })
        .toBeGreaterThan(0);
      const total = await matchesNumber(page);
      const loaded = await results(page).count();
      expect(loaded).toBeLessThan(total);

      await cards(page).last().scrollIntoViewIfNeeded();
      await expect
        .poll(() => results(page).count(), { timeout: ASYNC_UI_TIMEOUT_MS })
        .toBeGreaterThan(loaded);
      expect(await matchesNumber(page)).toBe(total);
    });
  }

  test('a fast scroll over the cards never moves the map', async ({ page }) => {
    await openMappedResults(page);
    const box = (await cards(page).first().boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let step = 0; step < SCROLLED_CARDS; step++) {
      await page.mouse.wheel(0, box.height);
      await page.waitForTimeout(80);
    }
    await page.waitForTimeout(LONGER_THAN_REST_MS);
    expect(await moves(page)).toBe(0);
  });

  test('a resting hover does not move the map and a card click does', async ({
    page,
  }) => {
    await openMappedResults(page);
    const located = await cardAddresses(page).count();
    const address = cardAddresses(page).nth(Math.floor(located / 2));
    await address.evaluate((element) =>
      element.scrollIntoView({ block: 'center' }),
    );
    await address.hover();
    await page.waitForTimeout(LONGER_THAN_REST_MS);
    expect(await moves(page)).toBe(0);
    await address.click();
    await expect.poll(() => moves(page)).toBeGreaterThan(0);
  });
});
