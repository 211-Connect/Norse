import { baseURL } from '../playwright.config';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** Bugs found by the v2 break-it sweep. Skips for tenants without v2. */

const PLACE = 'location=Seattle&coords=-122.3321,47.6062';

function searchUrl(params: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  return new URL(`${LOCALE}/search?${params}`, base).href;
}

test.beforeEach(async ({ page }) => {
  await page.goto(searchUrl(`query=food&${PLACE}`));
  test.skip(
    !(await page
      .getByTestId('search-inline-input')
      .waitFor({ timeout: SEARCH_NAV_TIMEOUT_MS })
      .then(() => true)
      .catch(() => false)),
    'tenant has no v2 search',
  );
});

test.describe('at 1280px', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('the page never scrolls the exit and crisis row away', async ({
    page,
  }) => {
    await expect(page.getByTestId('filter-scroll')).toBeVisible();
    await expect(async () => {
      await page.evaluate(() => window.scrollTo(0, 100000));
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  });
});

test('a negative page shows the first page', async ({ page }) => {
  await page.goto(searchUrl(`query=food&page=-1&${PLACE}`));
  await expect(page.getByText(/\b1-\d+ of [\d,]+/).first()).toBeVisible();
});

test('the crisis card asks no location when a place is set', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(searchUrl(`query=i+want+to+kill+myself&${PLACE}`));
  await expect(page.getByTestId('crisis-card')).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await expect(page.getByTestId('crisis-add-location')).toHaveCount(0);
});
