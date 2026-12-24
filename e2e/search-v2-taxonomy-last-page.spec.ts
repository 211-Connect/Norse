import { getCurrentTenant } from './fixtures/tenants';
import { expect, openTextSearch, SEATTLE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** A category search lists every service of the category, to the last page. */

const tenant = getCurrentTenant();
const PAGE_SIZE = 100;
const CATEGORY = 'BD';

// A person browsing a category wants to reach every service in it, up to the last page.
test('a category list reaches its last page with every service once', async ({
  page,
}) => {
  test.skip(!tenant.areaSearch, 'v2 tenants only');
  await page.setViewportSize({ width: 1280, height: 900 });
  await openTextSearch(page, CATEGORY, { ...SEATTLE, query_type: 'taxonomy' });
  const cards = page.getByTestId('resource-link');
  const totalText = page
    .getByText(/^All results: [\d,]+$/)
    .filter({ visible: true })
    .first();
  await expect(totalText).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  const total = Number((await totalText.innerText()).replace(/\D/g, ''));
  expect(total).toBeGreaterThan(PAGE_SIZE);

  const loadMore = page.getByTestId('load-more');
  await expect(async () => {
    for (const end of await loadMore.all()) {
      await end.scrollIntoViewIfNeeded({ timeout: 2000 });
    }
    await expect(loadMore).toHaveCount(0, { timeout: 2000 });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS * 3 });
  await expect(cards).toHaveCount(total, { timeout: SEARCH_NAV_TIMEOUT_MS });
  const hrefs = await cards.evaluateAll((links) =>
    links.map((link) => link.getAttribute('href')),
  );
  expect(new Set(hrefs).size).toBe(total);
});
