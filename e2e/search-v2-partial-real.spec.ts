import { execFileSync } from 'node:child_process';

import {
  expect,
  openTextSearch,
  SEATTLE,
  test,
  hasWashingtonV2Data,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * A list with a late search read says it is incomplete. Needs a local API whose
 * reads can be held: E2E_LATE_SWITCH names a Python script that takes 'on' or
 * 'off'.
 */

const lateSwitch = process.env.E2E_LATE_SWITCH;
const WAIT = { timeout: SEARCH_NAV_TIMEOUT_MS };

const late = (state: 'on' | 'off') =>
  execFileSync('python3', ['-I', lateSwitch!, state]);

test.describe.configure({ mode: 'serial' });

test.afterEach(() => {
  if (lateSwitch) late('off');
});

// A person who looks for help during a slow moment sees that the list is incomplete, and one press brings the whole list.
for (const width of [390, 1280]) {
  test(`at ${width} a late search says the list is incomplete and Load more completes it`, async ({
    page,
  }) => {
    test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
    test.skip(!lateSwitch, 'needs an API whose reads can be held');
    await page.setViewportSize({ width, height: 900 });
    await openTextSearch(page, 'food', SEATTLE);
    const cards = page.getByTestId('resource-link');
    await expect(cards.first()).toBeVisible(WAIT);

    late('on');
    const input = page.getByTestId('search-inline-input');
    await input.fill(width < 768 ? 'rent help' : 'utility help');
    await input.press('Enter');
    const loadMore = page.getByTestId('load-more');
    const failed = loadMore.getByRole('status');
    await expect(
      failed,
      "the page says 'More results did not load.'",
    ).toHaveText('More results did not load.', WAIT);
    const shown = await cards.count();

    late('off');
    await loadMore.getByRole('button').press('Enter');
    await expect(failed).toHaveCount(0, WAIT);
    await expect.poll(() => cards.count(), WAIT).toBeGreaterThan(shown);
  });
}
