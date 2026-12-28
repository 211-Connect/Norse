import { getCurrentTenant } from './fixtures/tenants';
import { expect, openTextSearch, test, hasWashingtonV2Data } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** 'Alphabetical by provider name' orders the cards by organization. */

const tenant = getCurrentTenant();
const provider = (title: string) =>
  title
    .split(/ offered (?:by|at) /)
    .at(-1)!
    .trim();
const opening = (title: string) => provider(title).slice(0, 4);

// An expert wants to scan services A to Z by provider name.
test('the provider name sort lists the organizations A to Z', async ({
  page,
}) => {
  test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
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
    const names = (await titles.allTextContents()).map(opening);
    expect(new Set(names).size).toBeGreaterThan(1);
    expect(names).toEqual(
      [...names].sort((a, b) =>
        a.localeCompare(b, 'en', { sensitivity: 'base' }),
      ),
    );
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
});
