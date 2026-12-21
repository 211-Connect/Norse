import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** The empty v2 results page: clearing filters is offered only when one is on. */

const tenant = getCurrentTenant();
const NOTHING_FOUND = 'qzxv wvkj zzqp';

function searchUrl(params: Record<string, string>) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.href;
}

for (const width of [390, 1280]) {
  test(`at ${width} an empty page with a filter on offers to clear it`, async ({
    page,
  }) => {
    test.skip(!tenant.areaSearch, 'v2 tenants only');
    await page.setViewportSize({ width, height: 900 });
    await page.goto(
      searchUrl({
        query: NOTHING_FOUND,
        'filters[focus_population][0]': 'Nobody at all',
      }),
    );
    const prompt = page
      .getByTestId('clear-filters-prompt')
      .filter({ visible: true });
    await expect(prompt).toContainText(
      'Try clearing filters to show more results',
      { timeout: SEARCH_NAV_TIMEOUT_MS },
    );
    await prompt.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page).not.toHaveURL(/filters/, {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(prompt).toHaveCount(0);
  });
}
