import AxeBuilder from '@axe-core/playwright';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test, waitForSearchResultsSettled } from './helpers';

/** v2 result cards: the end of a title keeps a gap from the favorite button. */

const tenant = getCurrentTenant();

const MIN_GAP_PX = 8;
const LONG_TITLE =
  ' Community Services Coordination and Family Support Program of the Greater Metropolitan Region';

function searchUrl(): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  return url.href;
}

for (const width of [390, 1280]) {
  test.describe(`v2 card title and favorite button at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });
    test.setTimeout(120_000);

    test('a long title keeps at least 8 px from the favorite button', async ({
      page,
    }) => {
      test.skip(!tenant.areaSearch, 'v2 tenants only');
      await page.goto(searchUrl());
      await waitForSearchResultsSettled(page);
      const card = page.locator('[data-search-result]').first();
      const title = card.getByTestId('resource-link').first();
      const favorite = card.getByTestId('favorite-btn').first();
      await expect(title).toBeVisible();
      await expect(favorite).toBeVisible();
      await title.evaluate((node, extra) => {
        node.append(extra);
      }, LONG_TITLE);
      const gap = await page.evaluate(
        ([titleSelector, favoriteSelector]) => {
          const first = document.querySelector('[data-search-result]')!;
          const title = first
            .querySelector(titleSelector)!
            .getBoundingClientRect();
          const heart = first
            .querySelector(favoriteSelector)!
            .getBoundingClientRect();
          const overlapsRows =
            title.top < heart.bottom && title.bottom > heart.top;
          return overlapsRows ? heart.left - title.right : Number.NaN;
        },
        ['[data-testid="resource-link"]', '[data-testid="favorite-btn"]'],
      );
      expect(gap).toBeGreaterThanOrEqual(MIN_GAP_PX);
    });

    test('the result cards have no targets closer than 24 px (axe target-size)', async ({
      page,
    }) => {
      test.skip(!tenant.areaSearch, 'v2 tenants only');
      await page.goto(searchUrl());
      await waitForSearchResultsSettled(page);
      await expect(page.locator('[data-search-result]').first()).toBeVisible();
      const results = await new AxeBuilder({ page })
        .include('[data-search-result]')
        .withRules(['target-size'])
        .analyze();
      expect(
        results.violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => n.target),
        })),
      ).toEqual([]);
    });
  });
}
