import { getCurrentTenant } from './fixtures/tenants';
import {
  closeFilters,
  expect,
  matchesCount,
  openFilterGroups,
  openFilters,
  openTextSearch,
  pickFromMatches,
  SEATTLE,
  test,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** A filter count follows the open list and equals the cards after the click. */

const tenant = getCurrentTenant();

const TWO_NEEDS = {
  ...SEATTLE,
  needs: 'N-FOD,N-HOU',
  query_type: 'hybrid',
};

const LISTS = [
  { name: 'Best', entry: null, query: 'food', params: SEATTLE },
  { name: 'All', entry: /^All results/, query: 'food', params: SEATTLE },
  {
    name: 'a need list',
    entry: /^Food \(/,
    query: 'i need help',
    params: TWO_NEEDS,
  },
];

// A person picking a filter wants as many services as its number said, in every list.
for (const { name, entry, query, params } of LISTS) {
  test(`in ${name} a filter leaves as many results as its count`, async ({
    page,
  }) => {
    test.skip(!tenant.areaSearch, 'v2 tenants only');
    await page.setViewportSize({ width: 1280, height: 900 });
    await openTextSearch(page, query, params);
    await expect(page.getByTestId('resource-link').first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    if (entry) await pickFromMatches(page, entry);
    await expect
      .poll(() => matchesCount(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
      .toBeGreaterThan(0);
    await openFilterGroups(page);
    const option = (await openFilters(page))
      .locator('[role="checkbox"]:enabled')
      .first();
    const countId = await option.getAttribute('aria-describedby');
    const count = page.locator(`[id="${countId}"] [aria-hidden="true"]`);
    await expect(count).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    const counted = Number((await count.innerText()).replace(/\D/g, ''));
    await option.click();
    await closeFilters(page);
    await expect
      .poll(() => matchesCount(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
      .toBe(counted);
  });
}
