import { getCurrentTenant } from './fixtures/tenants';
import {
  closeFilters,
  expect,
  matchesCount,
  openFilterGroups,
  openFilters,
  SEATTLE,
  test,
  v2Url,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** A blank search lists everything and keeps its question beside the list. */

const tenant = getCurrentTenant();

// A person browsing everything nearby wants the whole list, and still the question
// about what they need most, to narrow it when they choose.
for (const width of [390, 1280]) {
  test(`at ${width} a blank search keeps its question after a sort change, on page 2 and after a filter`, async ({
    page,
  }) => {
    test.skip(!tenant.areaSearch, 'v2 tenants only');
    await page.setViewportSize({ width, height: 900 });
    const cards = page.getByTestId('resource-link');
    const question = page
      .getByTestId('search-refine-question')
      .filter({ visible: true });

    const changes: Record<string, string>[] = [
      {},
      { sort: 'organization' },
      { page: '2' },
    ];
    for (const change of changes) {
      await page.goto(v2Url('search', { ...SEATTLE, ...change }));
      await expect(cards.first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(question.first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
    }

    await page.goto(v2Url('search', SEATTLE));
    await expect(cards.first()).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    expect(await matchesCount(page)).toBeGreaterThan(1000);
    await openFilterGroups(page);
    await (
      await openFilters(page)
    )
      .locator('[role="checkbox"]:enabled')
      .first()
      .click();
    await expect(page).toHaveURL(/filters/, {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await closeFilters(page);
    await expect(question.first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
  });
}
