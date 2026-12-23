import { getCurrentTenant } from './fixtures/tenants';
import { expect, openTextSearch, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** A text that names an organization offers only that organization. */

const tenant = getCurrentTenant();
const ORGANIZATION = 'Northwest Harvest';

for (const width of [390, 1280]) {
  test(`at ${width} 'Show only results for' filters to the organization and back`, async ({
    page,
  }) => {
    test.skip(!tenant.areaSearch, 'v2 tenants only');
    await page.setViewportSize({ width, height: 900 });
    await openTextSearch(page, ORGANIZATION);
    const only = page.getByTestId('organization-line-only');
    await expect(only).toHaveText(`Show only results for ${ORGANIZATION}`, {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });

    await only.click();
    await expect(page).toHaveURL(/[?&]organization_name=/, {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    const titles = page.getByTestId('resource-link');
    await expect(async () => {
      const names = await titles.allTextContents();
      expect(names.length).toBeGreaterThan(0);
      for (const name of names) expect(name).toContain(ORGANIZATION);
    }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });

    await page.getByTestId('organization-line-all').click();
    await expect(page).not.toHaveURL(/organization_name=/, {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
  });
}
