import {
  expect,
  expectOneCardPerCountedService,
  loadEveryCard,
  matchesCount,
  matchesEntries,
  openTextSearch,
  SEATTLE,
  test,
  hasWashingtonV2Data,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** A category search lists every service of the category, to the last page. */

const PAGE_SIZE = 100;
const CATEGORY = 'BD';

// A person browsing a category wants to reach every service in it, up to the last page.
test('a category list reaches its last page with every service once', async ({
  page,
}) => {
  test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
  await page.setViewportSize({ width: 1280, height: 900 });
  await openTextSearch(page, CATEGORY, { ...SEATTLE, query_type: 'taxonomy' });
  await expect
    .poll(() => matchesCount(page), {
      message: 'the result count is a menu with its number',
      timeout: SEARCH_NAV_TIMEOUT_MS,
    })
    .toBeGreaterThan(PAGE_SIZE);
  const total = await matchesCount(page);
  expect(
    await matchesEntries(page),
    'with nothing typed the menu holds All results alone',
  ).toEqual([expect.stringMatching(/^All results \([\d,]+\)$/)]);
  expect(total).toBeGreaterThan(PAGE_SIZE);

  await loadEveryCard(page);
  await expectOneCardPerCountedService(page, total);
});
