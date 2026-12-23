import { getCurrentTenant } from './fixtures/tenants';
import { expect, openTextSearch, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** 'Alphabetical by provider name' orders the cards by organization. */

const tenant = getCurrentTenant();
const comparable = (title: string) => title.replace(/^\s*\d+\s+/, '').trim();

test('the provider name sort lists the organizations A to Z', async ({
  page,
}) => {
  test.skip(!tenant.areaSearch, 'v2 tenants only');
  await page.setViewportSize({ width: 1280, height: 900 });
  await openTextSearch(page, tenant.broadQuery);
  const titles = page.getByTestId('resource-link');
  await expect(titles.first()).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });

  await page.locator('#sort-select').filter({ visible: true }).click();
  await page
    .getByRole('option', { name: 'Alphabetical by provider name' })
    .click();
  await expect(page).toHaveURL(/[?&]sort=organization/, {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await expect(async () => {
    const names = (await titles.allTextContents()).map(comparable);
    expect(names.length).toBeGreaterThan(1);
    expect(names).toEqual(
      [...names].sort((a, b) =>
        a.localeCompare(b, 'en', { sensitivity: 'base' }),
      ),
    );
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
});
