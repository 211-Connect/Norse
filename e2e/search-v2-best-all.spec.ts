import type { Page } from '@playwright/test';

import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  matchesCount,
  matchesEntries,
  openTextSearch,
  pickFromMatches,
  test,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** The lists Best and All in the Matches menu. */

const tenant = getCurrentTenant();

async function openBest(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await openTextSearch(page, 'food');
  await expect(page.getByTestId('resource-link').first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

async function expectAllOpen(page: Page, best: number) {
  await expect(page).toHaveURL(/[?&]relevance_cutoff=loose/, {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await expect
    .poll(() => matchesCount(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
    .toBeGreaterThanOrEqual(best);
}

for (const width of [390, 1280]) {
  test.describe(`at ${width}`, () => {
    test.beforeEach(async ({ page }) => {
      test.skip(!tenant.areaSearch, 'v2 tenants only');
      await openBest(page, width);
    });

    // A partner wants the good results first and every match on request,
    // so that nothing is hidden and no extra wait is added.
    test('a list shows its number only after it was opened, and keeps it', async ({
      page,
    }) => {
      const best = await matchesCount(page);
      expect(await matchesEntries(page)).toEqual(
        expect.arrayContaining([`Best (${best})`, 'All results']),
      );

      await pickFromMatches(page, /^All results/);
      await expectAllOpen(page, best);
      const all = await matchesCount(page);

      await pickFromMatches(page, /^Best/);
      await expect(page).not.toHaveURL(/relevance_cutoff=loose/);
      expect(await matchesEntries(page)).toEqual(
        expect.arrayContaining([`Best (${best})`, `All results (${all})`]),
      );
    });

    // A partner wants a shared or reloaded All list to stay All, and Back to return to Best.
    test('All stays open after a reload, and Back returns to Best', async ({
      page,
    }) => {
      const best = await matchesCount(page);
      await pickFromMatches(page, /^All results/);
      await expectAllOpen(page, best);

      await page.reload();
      await expectAllOpen(page, best);

      await page.goBack();
      await expect(page).not.toHaveURL(/relevance_cutoff=loose/);
      await expect
        .poll(() => matchesCount(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
        .toBe(best);
    });

    // A person who read every Best result wants to reach the rest.
    test('the end of Best offers All', async ({ page }) => {
      const best = await matchesCount(page);
      const end = page.getByTestId('end-of-best');
      await expect(async () => {
        await page.keyboard.press('End');
        await expect(end).toBeVisible({ timeout: 2000 });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS * 3 });
      await end.getByRole('button').click();
      await expectAllOpen(page, best);
    });
  });
}
