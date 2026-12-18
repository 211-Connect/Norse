import { baseURL } from '../playwright.config';
import {
  getCurrentTenant,
  getCurrentTenantKey,
  isV2SearchEnabledForCurrentTenant,
  V2_API_SITES,
} from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * The v2 projects (`v2-*`) run only on a site with v2 search on. These checks
 * make that rule fail loudly instead of skipping: a v2 site with no v2 search
 * box, no v2 API checks or no place fixtures is red; so is a site that has v2
 * API checks while its v2 is off. The Run E2E Test workflow also fails a v2 site
 * where no v2 browser test ran.
 */

const v2On = isV2SearchEnabledForCurrentTenant();
const tenantKey = getCurrentTenantKey();

test('v2 API checks exist exactly where v2 search is on', () => {
  const hasApiChecks = V2_API_SITES.some((site) => site.key === tenantKey);
  expect(
    hasApiChecks,
    `${tenantKey}: v2 search is ${v2On ? 'on' : 'off'}, v2 API checks are ${hasApiChecks ? 'listed' : 'missing'} (V2_API_SITES in e2e/fixtures/tenants.ts)`,
  ).toBe(v2On);
});

test.describe('a site with v2 search on', () => {
  test.skip(!v2On, 'v2 search is off on this site');

  test('has place fixtures for the browser tests', () => {
    expect(getCurrentTenant().areaSearch).toBeDefined();
  });

  test('shows the v2 search box', async ({ page }) => {
    const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
    await page.goto(new URL(`${LOCALE}/search?query=food`, base).href);
    await expect(page.getByTestId('search-inline-input-missing')).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
  });
});
