import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { isV2SearchEnabledForCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** A question above the results is in the server render: no card moves on load. */

const SETTLE_MS = 3000;

function searchUrl(query: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', query);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  return url.href;
}

async function recordFirstCardTops(page: Page) {
  await page.addInitScript(() => {
    const tops = new Set<number>();
    Object.assign(window, { firstCardTops: tops });
    const read = () => {
      const card = document.querySelector('[data-search-result] [id]');
      const box = card?.getBoundingClientRect();
      if (box && box.height > 0) tops.add(Math.round(box.top + window.scrollY));
      requestAnimationFrame(read);
    };
    requestAnimationFrame(read);
  });
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test.describe(`results load at ${viewport.width}px`, () => {
    test.skip(
      !isV2SearchEnabledForCurrentTenant(),
      'Needs a tenant with version2Enabled',
    );
    test.use({ viewport });

    for (const query of ['food and rent', 'I feel unsafe']) {
      test(`first card top is one value for '${query}'`, async ({ page }) => {
        await recordFirstCardTops(page);
        await page.goto(searchUrl(query));
        await expect(
          page.locator('[data-search-result] [id]').first(),
        ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(SETTLE_MS);

        const tops = await page.evaluate(() => [
          ...(window as unknown as { firstCardTops: Set<number> })
            .firstCardTops,
        ]);
        expect(tops).toHaveLength(1);
      });
    }
  });
}
