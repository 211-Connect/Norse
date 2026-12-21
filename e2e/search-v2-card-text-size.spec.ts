import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test, waitForSearchResultsSettled } from './helpers';

/** v2 result cards: title 10% smaller, description 10% larger than before. */

const tenant = getCurrentTenant();

const BEFORE_TITLE_PX = 23;
const BEFORE_DESCRIPTION_PX = 14;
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

    test('title is 10% smaller and description 10% larger', async ({
      page,
    }) => {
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
      expect(await sizeOf(title)).toBeCloseTo(BEFORE_TITLE_PX * 0.9, 0);
      const descriptionText = description.locator('p, div').last();
      const descriptionSize = await sizeOf(descriptionText);
      expect(
        Math.abs(descriptionSize - BEFORE_DESCRIPTION_PX * 1.1),
      ).toBeLessThan(TOLERANCE_PX);
    });
  });
}
