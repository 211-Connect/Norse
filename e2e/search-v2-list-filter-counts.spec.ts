import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  matchesCount,
  openFilterGroups,
  openFilters,
  openTextSearch,
  pickFromMatches,
  test,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** A filter count follows the open list and equals the cards after the click. */

const tenant = getCurrentTenant();

const LISTS = [
  { name: 'Best', entry: null },
  { name: 'All', entry: /^All results/ },
  { name: 'a need list', entry: /^Food \(/ },
];

// A person picking a filter wants as many services as its number said, in every list.
for (const { name, entry } of LISTS) {
  test(`in ${name} a filter leaves as many results as its count`, async ({
    page,
  }) => {
    test.skip(!tenant.areaSearch, 'v2 tenants only');
    await page.setViewportSize({ width: 1280, height: 900 });
    await openTextSearch(page, 'food');
    await expect(page.getByTestId('resource-link').first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    if (entry) await pickFromMatches(page, entry);
    await openFilterGroups(page);
    const option = (await openFilters(page))
      .locator('[role="checkbox"]:enabled')
      .first();
    const countId = await option.getAttribute('aria-describedby');
    const count = page.locator(`[id="${countId}"] [aria-hidden="true"]`);
    await expect(count).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    const counted = Number((await count.innerText()).replace(/\D/g, ''));
    await option.click();
    await expect
      .poll(() => matchesCount(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
      .toBe(counted);
  });
}
