import {
  expect,
  hasWashingtonV2Data,
  matchesCount,
  matchesEntries,
  SEATTLE,
  test,
  v2Url,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** A blank search lists the services. */

// A person browsing everything nearby wants the whole list, on every page and sort.
for (const width of [390, 1280]) {
  test(`at ${width} a blank search lists the services on page 1, after a sort change and on page 2`, async ({
    page,
  }) => {
    test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
    await page.setViewportSize({ width, height: 900 });
    const cards = page.getByTestId('resource-link');

    const changes: Record<string, string>[] = [{}, { sort: 'organization' }];
    for (const change of changes) {
      await page.goto(v2Url('search', { ...SEATTLE, ...change }));
      await expect(cards.first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
    }
    await page.goto(v2Url('search', SEATTLE));
    await expect(cards.first()).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    const firstOfPageOne = await cards.first().getAttribute('href');
    await page.goto(v2Url('search', { ...SEATTLE, page: '2' }));
    await expect(cards.first()).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(cards.first()).not.toHaveAttribute('href', firstOfPageOne!);

    await page.goto(v2Url('search', SEATTLE));
    await expect(cards.first()).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect
      .poll(() => matchesCount(page), {
        message: 'the result count is a menu with its number',
        timeout: SEARCH_NAV_TIMEOUT_MS,
      })
      .toBeGreaterThan(1000);
    expect(
      await matchesEntries(page),
      'with nothing typed the menu holds All results alone',
    ).toEqual([expect.stringMatching(/^All results \([\d,]+\)$/)]);
  });
}

// A person with a Spanish browser wants the page to stay as it arrived. The
// server wrote "5,403" and the browser "5403", so React drew the page again.
test.describe('a Spanish browser', () => {
  test.use({ locale: 'es' });

  test('a total over a thousand reads the same from the server and in the browser', async ({
    page,
  }) => {
    test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(v2Url('search', SEATTLE).replace('/en/', '/es/'), {
      waitUntil: 'load',
    });
    await expect
      .poll(() => matchesCount(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
      .toBeGreaterThan(1000);
    expect(errors, 'errors while the page starts').toEqual([]);
  });
});
