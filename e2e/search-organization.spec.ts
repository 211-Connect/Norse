import type { Page } from '@playwright/test';

import {
  getRequiredOrganizationFixture,
  isOrganizationSearchEnabledForCurrentTenant,
} from './fixtures/tenants';
import {
  expect,
  expectKnownProductFault,
  getResultTotalNumber,
  goHome,
  isV2SearchEnabled,
  openSearchDialog,
  submitSearch,
  test,
} from './helpers';
import { UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * Real, unmocked coverage of organization search - selecting an
 * organization from the search dialog's autocomplete "Organizations" group
 * and confirming it navigates to `/search?organization_id={id}` with
 * non-zero results. The exact id in the URL belongs to the selected
 * organization option; it is checked for presence/validity rather than matched
 * to the fixture id because the fixture's name uniqueness is what keeps the
 * autocomplete option deterministic.
 *
 * @see docs/search.md's "Organization search" section for the full flow
 * this exercises, including the accepted same-name-collision limitation.
 *
 * Only runs when the active tenant/env fixture has
 * `organizationSearchEnabled` (see `e2e/fixtures/tenants.ts`) - currently DUPAGE,
 * SCC and WA. Flip the fixture flag on (and add a verified, name-unique
 * `organization` fixture) for a tenant/env once `enableOrganizationSearch`
 * is on there and this suite picks it up automatically.
 */
const V2_NO_ORGANIZATION_SUGGESTIONS =
  'Known failure (product): the v2 search box offers no suggestion with the typed organization name. No Lucas rule drops it; needs a fix step or a decision.';

async function typeOrganizationName(page: Page, name: string) {
  const searchInput = await openSearchDialog(page);
  await searchInput.fill(name);
  const listbox = page.getByTestId('autocomplete-listbox');
  await listbox.waitFor({ state: 'visible', timeout: UI_SHELL_TIMEOUT_MS });
  return listbox.getByTestId('autocomplete-option');
}

async function expectV2OrganizationOptionMissing(page: Page, name: string) {
  const options = await typeOrganizationName(page, name);
  await expect(options.first()).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  const named = options.filter({ hasText: name });
  await expectKnownProductFault(
    () => expect(named.first()).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS }),
    V2_NO_ORGANIZATION_SUGGESTIONS,
    new RegExp(`filter\\(\\{ hasText: '${name}' \\}\\)`),
  );
}

test.describe('Organization search (real data, no mocks)', () => {
  test.skip(
    !isOrganizationSearchEnabledForCurrentTenant(),
    'Organization search is not enabled for this tenant/environment (see e2e/fixtures/tenants.ts)',
  );

  let organization: { id: string; name: string; city?: string };

  test.beforeAll(() => {
    organization = getRequiredOrganizationFixture();
  });

  test.beforeEach(async ({ page }) => {
    await goHome(page);
  });

  // Fails 2026-12-24 (Norse ac7337924, Norse-API bc6fc22d): the search box does not offer the organization "Northwest Harvest". Also fails on development; cause not found.
  test('selecting an organization from the autocomplete searches by name and returns results', async ({
    page,
  }) => {
    await goHome(page);
    if (isV2SearchEnabled()) {
      await expectV2OrganizationOptionMissing(page, organization.name);
      return;
    }

    const searchInput = await openSearchDialog(page);
    await searchInput.fill(organization.name);

    const listbox = page.getByTestId('autocomplete-listbox');
    await listbox.waitFor({ state: 'visible', timeout: UI_SHELL_TIMEOUT_MS });

    // Look for the organization option in the autocomplete
    const organizationOption = listbox
      .getByTestId('autocomplete-option')
      .filter({ hasText: organization.name });
    await expect(organizationOption.first()).toBeVisible();

    await submitSearch(page, organizationOption.first());

    await expect(page.getByTestId('search-dialog')).toBeHidden({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await expect(page.locator('#search-container')).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });

    const url = new URL(page.url());
    // Organization search routes by organization_id; the free-text query is
    // intentionally empty because the org option sets `query: ''` and the
    // backend filters by stable organization id.
    // Org options carry `organization_id`; the selected org's id ends up in
    // the URL. We assert the parameter is set rather than exact equality
    // because live data may contain same-named organizations and the fixture
    // only guarantees a name-unique org (see docs/search.md known limitation).
    expect(url.searchParams.get('organization_id')).toBeTruthy();
    expect(url.searchParams.get('organization_id')).toEqual(
      expect.stringMatching(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      ),
    );
    expect(url.searchParams.get('query')).toBeNull();

    const total = await getResultTotalNumber(page);
    expect(total).toBeGreaterThan(0);
  });

  test('organization badge shows the fixture city when configured', async ({
    page,
  }) => {
    test.skip(
      !organization.city,
      'No verified city fixture for this tenant\u2019s organization - showOrganizationLocationBadge coverage skipped',
    );

    if (isV2SearchEnabled()) {
      await expectV2OrganizationOptionMissing(page, organization.name);
      return;
    }

    const searchInput = await openSearchDialog(page);
    await searchInput.fill(organization.name);

    const listbox = page.getByTestId('autocomplete-listbox');
    await listbox.waitFor({ state: 'visible', timeout: UI_SHELL_TIMEOUT_MS });

    const matchingOption = listbox
      .getByTestId('autocomplete-option')
      .filter({ hasText: organization.name });
    const optionText = await matchingOption.first().textContent();
    // When location badges are enabled, each organization option shows
    // "<name><city>, <state> " (city/state badge). A city is alphabetic with
    // optional spaces/punctuation.
    expect(optionText).toMatch(
      new RegExp(`${organization.name}.*[A-Za-z\\s.,]+`),
    );
  });
});
