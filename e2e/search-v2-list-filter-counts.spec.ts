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

type CountedFilter = { option: Locator; counted: number };

async function countedFilters(page: Page, group: Locator) {
  const filters: CountedFilter[] = [];
  for (const option of await group
    .locator('[role="checkbox"]:enabled:not([aria-checked="true"])')
    .all()) {
    const countId = await option.getAttribute('aria-describedby');
    const count = page.locator(`[id="${countId}"] [aria-hidden="true"]`);
    if (!(await count.isVisible())) continue;
    const counted = Number((await count.innerText()).replace(/\D/g, ''));
    if (counted > 0) filters.push({ option, counted });
  }
  return filters;
}

async function openAllFilterGroups(page: Page) {
  await openFilterGroups(page);
  return (await openFilters(page)).locator('fieldset');
}

async function pickNarrowingFilter(page: Page) {
  const total = await matchesCount(page);
  const untouched = (await openAllFilterGroups(page)).filter({
    hasNot: page.getByRole('checkbox', { checked: true }),
  });
  const narrowing = (await countedFilters(page, untouched)).find(
    ({ counted }) => counted < total,
  );
  expect(narrowing, 'a filter that narrows the list').toBeDefined();
  await narrowing!.option.click();
  await closeFilters(page);
  await expect
    .poll(() => matchesCount(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
    .toBe(narrowing!.counted);
}

async function smallAndLargeFilterOfOneGroup(page: Page) {
  const total = await matchesCount(page);
  for (const group of await (await openAllFilterGroups(page)).all()) {
    const bySize = (await countedFilters(page, group))
      .filter(({ counted }) => counted < total)
      .sort((a, b) => a.counted - b.counted);
    const [small, large] = [bySize.at(0), bySize.at(-1)];
    if (small && large && small.counted < large.counted)
      return { small, large };
  }
  throw new Error('No filter group has two filters of different size');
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

// A person who ticks two languages wants the services for either one, so the second tick adds services.
test('a second filter of the same group adds its services', async ({
  page,
}) => {
  test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
  await page.setViewportSize({ width: 1280, height: 900 });
  await openTextSearch(page, 'food', SEATTLE);
  await expect
    .poll(() => matchesCount(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
    .toBeGreaterThan(0);
  const { small, large } = await smallAndLargeFilterOfOneGroup(page);
  const names = await Promise.all(
    [small, large].map(({ option }) => option.getAttribute('id')),
  );
  for (const name of names) {
    await openAllFilterGroups(page);
    await page.locator(`[role="checkbox"][id="${name}"]`).click();
    await expect(page.locator(`[role="checkbox"][id="${name}"]`)).toBeChecked();
  }
  await closeFilters(page);
  await expect(async () => {
    const total = await matchesCount(page);
    expect(total).toBeGreaterThanOrEqual(large.counted);
    expect(total).toBeLessThanOrEqual(small.counted + large.counted);
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
});
