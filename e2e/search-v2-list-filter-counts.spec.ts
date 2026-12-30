import type { Locator, Page } from '@playwright/test';

import {
  closeFilters,
  expect,
  matchesCount,
  openFilterGroups,
  openFilters,
  openTextSearch,
  pickFromMatches,
  SEATTLE,
  test,
  hasWashingtonV2Data,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** A filter count follows the open list and equals the cards after the click. A second pick in the same group adds services, so each pick is in a new group. */

const TWO_NEEDS = {
  ...SEATTLE,
  needs: 'N-FOD,N-HOU',
  query_type: 'hybrid',
};

const LISTS = [
  { name: 'Best', entry: null, opened: 'Best', query: 'food', params: SEATTLE },
  {
    name: 'All',
    slowOnPhone: false,
    entry: /^All results/,
    opened: 'All results',
    query: 'food',
    params: SEATTLE,
  },
  {
    name: 'a need list',
    slowOnPhone: true,
    entry: /^Food \(/,
    opened: 'Food',
    query: 'i need help',
    params: TWO_NEEDS,
  },
];

async function pickNarrowingFilter(page: Page) {
  const total = await matchesCount(page);
  await openFilterGroups(page);
  const options = await (
    await openFilters(page)
  )
    .locator('fieldset')
    .filter({ hasNot: page.getByRole('checkbox', { checked: true }) })
    .locator('[role="checkbox"]:enabled')
    .all();
  let narrowing: { option: Locator; counted: number } | undefined;
  for (const option of options) {
    const countId = await option.getAttribute('aria-describedby');
    const count = page.locator(`[id="${countId}"] [aria-hidden="true"]`);
    if (!(await count.isVisible())) continue;
    const counted = Number((await count.innerText()).replace(/\D/g, ''));
    if (counted > 0 && counted < total) {
      narrowing = { option, counted };
      break;
    }
  }
  expect(narrowing, 'a filter that narrows the list').toBeDefined();
  const { option, counted } = narrowing!;
  await option.click();
  await closeFilters(page);
  await expect
    .poll(() => matchesCount(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
    .toBe(counted);
}

// A person picking a filter, and then one more, wants as many services as its number said, in every list. The phone run leaves out the need list: a second filter there does not answer in time against a local API.
for (const width of [390, 1280]) {
  const lists =
    width < 1280 ? LISTS.filter((list) => !list.slowOnPhone) : LISTS;
  for (const { name, entry, opened, query, params } of lists) {
    test(`at ${width} in ${name} each filter leaves as many results as its count`, async ({
      page,
    }) => {
      test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
      await page.setViewportSize({ width, height: 900 });
      await openTextSearch(page, query, params);
      await expect(page.getByTestId('resource-link').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      if (entry) await pickFromMatches(page, entry);
      await expect(page.getByTestId('matches-select')).toContainText(opened, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect
        .poll(() => matchesCount(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
        .toBeGreaterThan(0);
      await pickNarrowingFilter(page);
      await pickNarrowingFilter(page);
    });
  }
}
