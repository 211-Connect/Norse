import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** After Continue on a scrolled question, the next question's top is in view. */

const tenant = getCurrentTenant();

function searchUrl(query: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', query);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  return url.href;
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test.describe(`question scroll at ${viewport.width}px`, () => {
    test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
    test.use({ viewport });

    test('Continue on a scrolled question scrolls to the next question top', async ({
      page,
    }) => {
      await page.goto(searchUrl('homeless'));
      const question = page.getByTestId('search-refine-question');
      await expect(question).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const firstId = await question.getAttribute('data-question');
      await question.getByTestId('option-card').first().click();
      await page.evaluate(() => window.scrollTo(0, 400));
      await page.waitForTimeout(300);
      await page.getByTestId('refine-continue').click();
      await expect(question).not.toHaveAttribute('data-question', firstId!, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect
        .poll(
          async () =>
            (await question.evaluate((el) => el.getBoundingClientRect().top)) >=
            -1,
          { timeout: 5000 },
        )
        .toBe(true);
    });
  });
}
