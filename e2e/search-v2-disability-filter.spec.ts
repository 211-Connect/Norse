import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  getResultTotalNumber,
  openFilterGroups,
  openFilters,
  openTextSearch,
  test,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** A facet key with `&` reaches the search, so its filter narrows the list. */

const tenant = getCurrentTenant();

test('a disability filter leaves as many results as its count', async ({
  page,
}) => {
  test.skip(!tenant.areaSearch, 'v2 tenants only');
  await page.setViewportSize({ width: 1280, height: 900 });
  await openTextSearch(page, tenant.broadQuery);
  await expect(page.getByTestId('resource-link').first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  const before = await getResultTotalNumber(page);

  await openFilterGroups(page);
  const group = (await openFilters(page)).getByRole('group', {
    name: /disabilit/i,
  });
  const option = group.getByRole('checkbox').first();
  const countId = await option.getAttribute('aria-describedby');
  const counted = Number(
    (
      await page.locator(`[id="${countId}"] [aria-hidden="true"]`).innerText()
    ).replace(/\D/g, ''),
  );
  expect(counted).toBeLessThan(before);
  await option.click();

  await expect(page).toHaveURL(/disabilities(_|%5F)(%26|&)/i, {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await expect
    .poll(() => getResultTotalNumber(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
    .toBe(counted);
});
