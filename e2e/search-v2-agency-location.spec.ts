import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  getCurrentTenant,
  getRequiredOrganizationFixture,
  isOrganizationSearchEnabledForCurrentTenant,
} from './fixtures/tenants';
import { expect, LOCALE, test, waitForSearchResultsSettled } from './helpers';
import {
  KEYBOARD_UI_STABILITY_MS,
  SEARCH_NAV_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
} from './timeouts';

/**
 * ISS-3059, v2 half: an agency picked from the suggestions scopes the search
 * by `organization_id`. Changing the location in the v2 results box keeps it;
 * typing new text drops it. Skips for tenants without v2 or agency search.
 */

const tenant = getCurrentTenant();
const areas = tenant.areaSearch;
const START = { location: 'Seattle', coords: '-122.3321,47.6062' };

function agencyUrl(organization: { id: string; name: string }): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', organization.name);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('organization_id', organization.id);
  url.searchParams.set('location', START.location);
  url.searchParams.set('coords', START.coords);
  return url.href;
}

const param = (page: Page, key: string) =>
  new URL(page.url()).searchParams.get(key);

const openButton = (page: Page) =>
  page.getByRole('button', { name: /^(Change location|Add your location)/ });
const field = (page: Page) =>
  page.getByTestId('location-field').getByRole('combobox');
const clearButton = (page: Page) =>
  page.getByTestId('location-field').getByTestId('search-clear-btn');

async function pickLocation(page: Page, typed: string, suggestion: string) {
  const quick = { timeout: KEYBOARD_UI_STABILITY_MS };
  await expect(async () => {
    if (!(await field(page).isVisible())) await openButton(page).click(quick);
    await field(page).focus(quick);
    await expect(field(page)).toBeFocused(quick);
  }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
  await clearButton(page).click();
  await field(page).pressSequentially(typed);
  await page.getByRole('option', { name: suggestion, exact: true }).click();
  await expect
    .poll(() => param(page, 'location'), { timeout: SEARCH_NAV_TIMEOUT_MS })
    .toBe(suggestion);
}

test.describe('v2 picked agency and location', () => {
  test.skip(
    !isOrganizationSearchEnabledForCurrentTenant() || !areas?.city,
    'needs agency search and area fixtures',
  );

  test.beforeEach(async ({ page }) => {
    await page.goto(agencyUrl(getRequiredOrganizationFixture()), {
      waitUntil: 'domcontentloaded',
    });
    await waitForSearchResultsSettled(page);
    test.skip(
      !(await page.getByTestId('search-inline-input').isVisible()),
      'tenant has no v2 search',
    );
  });

  test('a new location keeps the picked agency', async ({ page }) => {
    const organization = getRequiredOrganizationFixture();
    await pickLocation(page, areas!.city!.typed, areas!.city!.suggestion);
    expect(param(page, 'organization_id')).toBe(organization.id);
    await expect(page.getByTestId('search-inline-input')).toHaveValue(
      organization.name,
    );
  });

  test('typing new text drops the picked agency', async ({ page }) => {
    const input = page.getByTestId('search-inline-input');
    await input.fill(tenant.broadQuery);
    await input.press('Enter');
    await expect
      .poll(() => param(page, 'query'), { timeout: SEARCH_NAV_TIMEOUT_MS })
      .toBe(tenant.broadQuery);
    expect(param(page, 'organization_id')).toBeNull();
  });
});
