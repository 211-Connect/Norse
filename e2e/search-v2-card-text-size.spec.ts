import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test, waitForSearchResultsSettled } from './helpers';

/** Logged-out v2 result cards: a bigger title and a shorter, smaller description. */

const tenant = getCurrentTenant();

const REM_PX = 16;
const TITLE_PX_BY_WIDTH: Record<number, number> = {
  390: 1.5 * REM_PX,
  1280: 1.35 * REM_PX,
};
const DESCRIPTION_PX = 14;
const TOLERANCE_PX = 0.3;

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
  test.describe(`v2 card text size at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });
    test.setTimeout(120_000);

    // A person looking for help scans cards fast: a clear name over a quiet, short text.
    test('title and description have the decided sizes', async ({ page }) => {
      await page.goto(searchUrl());
      await waitForSearchResultsSettled(page);
      const card = page.locator('[data-search-result]').first();
      const title = card.getByTestId('resource-link').first();
      await expect(title).toBeVisible();
      const description = card.getByTestId('card-description').first();
      test.skip(
        (await description.count()) === 0,
        'not the v2 compact card layout',
      );
      const sizeOf = (locator: typeof title) =>
        locator.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      expect(
        Math.abs((await sizeOf(title)) - TITLE_PX_BY_WIDTH[width]),
      ).toBeLessThan(TOLERANCE_PX);
      const descriptionText = description.locator('p, div').last();
      const descriptionSize = await sizeOf(descriptionText);
      expect(Math.abs(descriptionSize - DESCRIPTION_PX)).toBeLessThan(
        TOLERANCE_PX,
      );
    });
  });
}
