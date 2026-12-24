import { getCurrentTenant } from './fixtures/tenants';
import { expect, SEATTLE, test, v2Url } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** A blank search lists the services. */

const tenant = getCurrentTenant();

// A person browsing everything nearby wants the whole list, on every page and sort.
for (const width of [390, 1280]) {
  test(`at ${width} a blank search lists the services on page 1, after a sort change and on page 2`, async ({
    page,
  }) => {
    test.skip(!tenant.areaSearch, 'v2 tenants only');
    await page.setViewportSize({ width, height: 900 });
    const cards = page.getByTestId('resource-link');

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
    }

    await page.goto(v2Url('search', SEATTLE));
    await expect(cards.first()).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    const total = page
      .getByText(/^All results: [\d,]+$/)
      .filter({ visible: true });
    await expect(total.first()).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    expect(
      Number((await total.first().innerText()).replace(/\D/g, '')),
    ).toBeGreaterThan(1000);
  });
}
