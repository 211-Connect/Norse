import type { Page, Request } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { expect, LOCALE, openFilterGroups, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * A filter click commits at once and the browser fetches the answer: no page
 * round trip waits on the server, the unfiltered pins are not fetched again,
 * and the reverse-geocode server action runs at most once per click.
 * Skips for tenants without v2.
 */

const PLACE = 'location=Seattle&coords=-122.3321,47.6062';

function searchUrl(params: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  return new URL(`${LOCALE}/search?${params}`, base).href;
}

const cardIds = (page: Page) =>
  page
    .locator('[data-search-result] [id]')
    .evaluateAll((nodes) => nodes.map((node) => node.id).join('|'));

function countRequests(page: Page) {
  const counts = { v2: 0, pinsUnfiltered: 0, pinsFiltered: 0, actions: 0 };
  page.on('request', (request: Request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith('/api/v2-search')) counts.v2 += 1;
    if (url.pathname.endsWith('/api/search-pins')) {
      if (/filters/.test(decodeURIComponent(url.search)))
        counts.pinsFiltered += 1;
      else counts.pinsUnfiltered += 1;
    }
    if (request.method() === 'POST' && request.headers()['next-action']) {
      counts.actions += 1;
    }
  });
  return counts;
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`filter click speed at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('a filter click is fetched by the browser and wastes no calls', async ({
      page,
    }) => {
      await page.route(/^(tel|sms):/, (route) => route.abort());
      await page.goto(searchUrl(`query=food&${PLACE}`));
      test.skip(
        !(await page
          .getByTestId('search-inline-input')
          .waitFor({ timeout: SEARCH_NAV_TIMEOUT_MS })
          .then(() => true)
          .catch(() => false)),
        'tenant has no v2 search',
      );
      const openFilters = page.getByRole('button', {
        name: /^(sort and )?filter$/i,
      });
      const options = page.locator('button[role=checkbox]:visible');
      await expect(async () => {
        if (await openFilters.isVisible()) await openFilters.click();
        await openFilterGroups(page);
        await expect(options.nth(0)).toBeVisible({ timeout: 3000 });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(async () => {
        expect((await cardIds(page)).length).toBeGreaterThan(0);
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await page.waitForLoadState('networkidle').catch(() => undefined);

      const before = await cardIds(page);
      const counts = countRequests(page);
      const start = Date.now();
      await options.nth(0).click();
      await expect(async () => {
        expect(await cardIds(page)).not.toBe(before);
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS * 2, intervals: [25] });
      const ms = Date.now() - start;
      await page.waitForLoadState('networkidle').catch(() => undefined);

      console.log(
        `FILTER-SPEED width=${viewport.width} ms=${ms} v2Api=${counts.v2} pinsUnfiltered=${counts.pinsUnfiltered} pinsFiltered=${counts.pinsFiltered} serverActions=${counts.actions}`,
      );
      expect(
        counts.v2,
        'the browser fetches the filtered search',
      ).toBeGreaterThan(0);
      expect(
        counts.pinsUnfiltered,
        'unfiltered pins are not fetched again',
      ).toBe(0);
      expect(
        counts.actions,
        'reverse geocode runs at most once',
      ).toBeLessThanOrEqual(1);
    });
  });
}
