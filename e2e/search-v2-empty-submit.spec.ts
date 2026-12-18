import { baseURL } from '../playwright.config';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** Skips for tenants without the v2 landing page. */

for (const width of [390, 1280]) {
  test.describe(`empty submit at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });
    test.setTimeout(120_000);

    test('an empty "Tell us what you need" box runs the search with no error', async ({
      page,
    }) => {
      const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
      await page.goto(new URL(`${LOCALE}/find`, base).href, {
        waitUntil: 'networkidle',
      });
      const input = page.getByTestId('landing-input');
      test.skip(!(await input.isVisible()), 'no v2 landing');
      await expect(input).toHaveValue('');
      await page.getByTestId('landing-submit').click();
      await page.waitForURL(/\/search(\?|$)/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.locator('#search-results-heading')).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      expect(new URL(page.url()).searchParams.has('query')).toBe(false);
      await expect(page.getByRole('alert')).toHaveCount(0);
    });
  });
}
