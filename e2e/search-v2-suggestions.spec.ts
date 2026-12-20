import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  getCurrentTenant,
  isOrganizationSearchEnabledForCurrentTenant,
} from './fixtures/tenants';
import { expect, isLocationRequired, LOCALE, test } from './helpers';
import {
  AUTOCOMPLETE_TIMEOUT_MS,
  SEARCH_NAV_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
} from './timeouts';

/**
 * The suggestion list of the v2 search box: on the results page (a second
 * search shows the same list as the home page) and its groups. Skips for
 * tenants without v2 search.
 */

const tenant = getCurrentTenant();
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };
const OPTIONS_PER_GROUP = 3;

async function openResults(page: Page) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('coords', '-122.33,47.60');
  url.searchParams.set('distance', '10');
  await page.goto(url.href, { waitUntil: 'networkidle' });
  test.skip(
    !(await page.getByTestId('search-inline-input').isVisible()),
    'tenant has no v2 search',
  );
}

async function openLanding(page: Page) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  await page.goto(new URL(`${LOCALE}/find`, base).href, {
    waitUntil: 'networkidle',
  });
  test.skip(
    !(await page.getByTestId('landing-input').isVisible()),
    'tenant has no v2 search',
  );
}

const suggestionList = (page: Page) =>
  page.getByTestId('search-need-suggestions').getByRole('listbox');
const groupsOf = (list: Locator) => list.getByRole('group');
const optionsOf = (group: Locator) => group.getByRole('option');

async function settledTop(locator: Locator) {
  let previous = Number.NaN;
  await expect
    .poll(
      async () => {
        const current = (await locator.boundingBox())!.y;
        const stable = current === previous;
        previous = current;
        return stable;
      },
      { intervals: [250] },
    )
    .toBe(true);
  return previous;
}

async function expectCappedGroups(list: Locator) {
  const groups = groupsOf(list);
  await expect(groups.first()).toBeVisible({
    timeout: AUTOCOMPLETE_TIMEOUT_MS,
  });
  for (const group of await groups.all()) {
    expect(await optionsOf(group).count()).toBeLessThanOrEqual(
      OPTIONS_PER_GROUP,
    );
  }
}

for (const viewport of [DESKTOP, PHONE]) {
  test.describe(`v2 results page suggestions at ${viewport.width}px`, () => {
    test.use({ viewport, hasTouch: viewport === PHONE });

    test('a second search shows the suggestion list under the box', async ({
      page,
    }) => {
      await openResults(page);
      const input = page.getByTestId('search-inline-input');
      await expect(page.locator('[data-search-result]').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await input.click();
      await input.fill(tenant.broadQuery.slice(0, 4));

      const list = suggestionList(page);
      await expect(list).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
      await expect(list.getByRole('option').first()).toBeVisible();
    });

    test('the list opens over the page and moves no result', async ({
      page,
    }) => {
      await openResults(page);
      const result = page.getByTestId('resource-link').first();
      await expect(result).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const input = page.getByTestId('search-inline-input');
      await input.click();
      const before = await settledTop(result);
      await input.fill(tenant.broadQuery.slice(0, 4));
      await expect(suggestionList(page)).toBeVisible({
        timeout: AUTOCOMPLETE_TIMEOUT_MS,
      });
      expect(
        Math.abs((await result.boundingBox())!.y - before),
      ).toBeLessThanOrEqual(1);
    });

    test('a picked suggestion opens its results and closes the list', async ({
      page,
    }) => {
      await openResults(page);
      const input = page.getByTestId('search-inline-input');
      await input.click();
      await input.fill(tenant.broadQuery.slice(0, 4));
      const list = suggestionList(page);
      const first = list.getByRole('option').first();
      await expect(first).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
      const before = page.url();
      await first.click();
      await expect(list).toBeHidden({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect.poll(() => page.url()).not.toBe(before);
    });

    test('Enter with no highlighted suggestion still runs the typed search', async ({
      page,
    }) => {
      await openResults(page);
      const input = page.getByTestId('search-inline-input');
      await input.click();
      await input.fill('zzqxv unmatched words');
      await input.press('Enter');
      await expect
        .poll(() => new URL(page.url()).searchParams.get('query'), {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        })
        .toBe('zzqxv unmatched words');
    });
  });
}

test.describe('v2 suggestion groups at 1280px', () => {
  test.use({ viewport: DESKTOP });

  test('each group shows at most 3 options and every group header is in view', async ({
    page,
  }) => {
    await openLanding(page);
    await page.getByTestId('landing-input').fill(tenant.broadQuery);
    const list = suggestionList(page);
    await expect(list).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
    await expectCappedGroups(list);

    const groups = await groupsOf(list).all();
    for (const group of groups) {
      const headerId = await group.getAttribute('aria-labelledby');
      if (!headerId) continue;
      await expect(page.locator(`[id="${headerId}"]`)).toBeInViewport();
    }
  });

  test('Show more lists more of each group and then goes away', async ({
    page,
  }) => {
    await openLanding(page);
    await page.getByTestId('landing-input').fill(tenant.broadQuery);
    const list = suggestionList(page);
    await expect(list).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
    const more = page.getByTestId('search-need-suggestions-more');
    const hasMore = await more
      .waitFor({ state: 'visible', timeout: AUTOCOMPLETE_TIMEOUT_MS })
      .then(
        () => true,
        () => false,
      );
    test.skip(!hasMore, 'no group has more than 3 suggestions here');
    const before = await list.getByRole('option').count();
    await more.click();
    await expect
      .poll(() => list.getByRole('option').count())
      .toBeGreaterThan(before);
    await expect(more).toBeHidden();
  });

  test.describe('organizations', () => {
    test.skip(
      !isOrganizationSearchEnabledForCurrentTenant(),
      'Organization search is not enabled for this tenant (e2e/fixtures/tenants.ts)',
    );

    test('a typed organization name lists it in the last group, after the other groups', async ({
      page,
    }) => {
      const organization = tenant.organization!;
      await openLanding(page);
      await page.getByTestId('landing-input').fill(organization.name);
      const list = suggestionList(page);
      await expect(list).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
      const match = list
        .getByRole('option')
        .filter({ hasText: organization.name });
      await expect(match.first()).toBeVisible();
      const groups = await groupsOf(list).all();
      const last = groups[groups.length - 1];
      await expect(
        optionsOf(last).filter({ hasText: organization.name }).first(),
      ).toBeVisible();
      await expectCappedGroups(list);
    });

    test('picking an organization on the results page scopes the search to it', async ({
      page,
    }) => {
      const organization = tenant.organization!;
      await page.setViewportSize(DESKTOP);
      await openResults(page);
      const input = page.getByTestId('search-inline-input');
      await input.click();
      await input.fill(organization.name);
      const option = suggestionList(page)
        .getByRole('option')
        .filter({ hasText: organization.name })
        .first();
      await expect(option).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
      await option.click();
      await expect
        .poll(() => new URL(page.url()).searchParams.get('organization_id'), {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        })
        .toBeTruthy();
    });
  });
});

test.describe('v2 results page suggestions on a site that requires a place', () => {
  test.use({ viewport: DESKTOP });

  test('picking a suggestion with no place asks where to look and shows no results', async ({
    page,
  }) => {
    test.skip(!isLocationRequired(), 'the site does not require a place');
    const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
    const url = new URL(`${LOCALE}/search`, base);
    url.searchParams.set('query', tenant.broadQuery);
    await page.goto(url.href, { waitUntil: 'networkidle' });
    const input = page.getByTestId('search-inline-input');
    test.skip(!(await input.isVisible()), 'tenant has no v2 search');
    await input.click();
    await input.fill(tenant.broadQuery.slice(0, 4));
    const first = suggestionList(page).getByRole('option').first();
    await expect(first).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
    await first.click();
    await expect(page.getByText('Where should we look?')).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(page.getByTestId('resource-link')).toHaveCount(0);
  });
});
