import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  getSearchMap,
  LOCALE,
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
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  await page.goto(url.href);
  await waitForSearchResultsSettled(page);
}

const cards = (page: Page) => page.locator('[data-search-result] [id]:visible');

async function countOf(page: Page) {
  const text = await page
    .locator('[data-testid="matches-select"]:visible')
    .innerText();
  const found = /·\s*([\d,]+) of ([\d,]+)/.exec(text);
  const number = (value?: string) => Number(value?.replaceAll(',', ''));
  return { loaded: number(found?.[1]), total: number(found?.[2]) };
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
    test(`Matches shows the loaded and total counts at ${size.width}`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await openResults(page);
      await expect
        .poll(async () => (await countOf(page)).total, {
          timeout: ASYNC_UI_TIMEOUT_MS,
        })
        .toBeGreaterThan(0);
      const first = await countOf(page);
      expect(first.loaded).toBeLessThan(first.total);

      await cards(page).last().scrollIntoViewIfNeeded();
      await expect
        .poll(async () => (await countOf(page)).loaded, {
          timeout: ASYNC_UI_TIMEOUT_MS,
        })
        .toBeGreaterThan(first.loaded);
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

  test('a short hover does not move the map and a rest does', async ({
    page,
  }) => {
    await openMappedResults(page);
    let index = SCROLLED_CARDS;
    for (; index > 10; index--) {
      await cards(page).nth(index).hover();
      await page.waitForTimeout(LONGER_THAN_REST_MS);
      if ((await moves(page)) > 0) break;
    }
    expect(await moves(page)).toBeGreaterThan(0);

    await getSearchMap(page).hover();
    await page.waitForTimeout(LONGER_THAN_REST_MS * 2);
    const before = await moves(page);
    await cards(page).nth(index).hover();
    await page.waitForTimeout(150);
    await getSearchMap(page).hover();
    await page.waitForTimeout(LONGER_THAN_REST_MS);
    expect(await moves(page)).toBe(before);
  });
});
