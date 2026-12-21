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
const optionsOf = (group: Locator) =>
  group.locator('[role=option]:not([data-more-row])');
const moreRowsOf = (list: Locator) => list.locator('[data-more-row]');
const showMoreControls = (page: Page) =>
  page.getByTestId('search-need-suggestions-more');
const visibleCallLinks = (page: Page) =>
  page.getByTestId('always-on-911-link').filter({ visible: true });
const isGray = ([red, green, blue]: number[]) =>
  Math.abs(red - green) <= 30 && Math.abs(green - blue) <= 30;
const channelsOf = (element: Locator) =>
  element.evaluate((node) =>
    getComputedStyle(node.querySelector('span') ?? node)
      .color.match(/\d+/g)!
      .slice(0, 3)
      .map(Number),
  );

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

async function settledBox(locator: Locator) {
  let previous = '';
  await expect
    .poll(
      async () => {
        const current = JSON.stringify(await locator.boundingBox());
        const stable = current === previous;
        previous = current;
        return stable;
      },
      { intervals: [250] },
    )
    .toBe(true);
  return (await locator.boundingBox())!;
}

async function settledScrollTop(list: Locator) {
  let previous = -1;
  await expect
    .poll(
      async () => {
        const current = await list.evaluate((el) => el.scrollTop);
        const stable = current === previous;
        previous = current;
        return stable;
      },
      { intervals: [150] },
    )
    .toBe(true);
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

    test('the call buttons sit above the box and the list opens directly below it', async ({
      page,
    }) => {
      await openResults(page);
      await expect(page.locator('[data-search-result]').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      const input = page.getByTestId('search-inline-input');
      await input.click();
      await input.fill(tenant.broadQuery.slice(0, 4));
      const list = suggestionList(page);
      await expect(list).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
      const calls = visibleCallLinks(page);
      await expect(calls.first()).toBeVisible();

      const inputBox = await settledBox(input);
      for (const call of await calls.all()) {
        const callBox = (await call.boundingBox())!;
        expect(callBox.y + callBox.height).toBeLessThanOrEqual(inputBox.y + 1);
      }
      const listBox = await settledBox(list);
      const gap = listBox.y - (inputBox.y + inputBox.height);
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThanOrEqual(12);
    });

    test('scrolling the suggestion list keeps the box open and focused', async ({
      page,
    }) => {
      await openResults(page);
      await expect(page.locator('[data-search-result]').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      const input = page.getByTestId('search-inline-input');
      await input.click();
      await input.fill(tenant.broadQuery.slice(0, 2));
      const list = suggestionList(page);
      await expect(list).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
      const more = showMoreControls(page);
      while (await more.count()) {
        const options = await list.getByRole('option').count();
        const controls = await more.count();
        await more.first().click();
        await expect
          .poll(() => list.getByRole('option').count())
          .toBeGreaterThan(options);
        await expect.poll(() => more.count()).toBeLessThan(controls);
      }
      await expect
        .poll(() => list.evaluate((el) => el.scrollHeight - el.clientHeight))
        .toBeGreaterThan(0);

      const openHeight = (await settledBox(input)).height;
      const range = await list.evaluate(
        (el) => el.scrollHeight - el.clientHeight,
      );
      await list.hover();
      for (const delta of [range / 2, range, -range / 2, -range]) {
        await page.mouse.wheel(0, delta);
        await settledScrollTop(list);
      }

      await expect(input).toBeFocused();
      await expect(list).toBeVisible();
      expect((await input.boundingBox())!.height).toBeGreaterThanOrEqual(
        openHeight - 1,
      );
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

  test('each group with more options ends with its own gray Show more row, and a click lists more of that group in place', async ({
    page,
  }) => {
    await openLanding(page);
    await page.getByTestId('landing-input').fill(tenant.broadQuery);
    const list = suggestionList(page);
    await expect(list).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
    await expectCappedGroups(list);
    const rows = moreRowsOf(list);
    const hasMore = await showMoreControls(page)
      .first()
      .waitFor({ state: 'visible', timeout: AUTOCOMPLETE_TIMEOUT_MS })
      .then(
        () => true,
        () => false,
      );
    test.skip(!hasMore, 'no group has more than 3 suggestions here');

    await expect(rows.first()).toBeVisible();
    const group = groupsOf(list)
      .filter({ has: page.locator('[data-more-row]') })
      .first();
    const row = group.locator('[data-more-row]');
    await expect(row).toHaveCount(1);
    const headerId = (await group.getAttribute('aria-labelledby'))!;
    const sameGroup = page.locator(
      `[role="group"][aria-labelledby="${headerId}"]`,
    );
    const lastOption = optionsOf(group).last();
    expect(isGray(await channelsOf(row))).toBe(true);
    const rowBox = (await row.boundingBox())!;
    const lastBox = (await lastOption.boundingBox())!;
    expect(Math.abs(rowBox.x - lastBox.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(rowBox.height - lastBox.height)).toBeLessThanOrEqual(2);
    expect(rowBox.y).toBeGreaterThanOrEqual(lastBox.y + lastBox.height - 1);

    const shownBefore = await optionsOf(group).allTextContents();
    await row.click();
    await expect
      .poll(() => optionsOf(sameGroup).count())
      .toBeGreaterThan(shownBefore.length);
    await expect(sameGroup.locator('[data-more-row]')).toHaveCount(0);
    const shownAfter = await optionsOf(sameGroup).allTextContents();
    expect(shownAfter.slice(0, shownBefore.length)).toEqual(shownBefore);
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
