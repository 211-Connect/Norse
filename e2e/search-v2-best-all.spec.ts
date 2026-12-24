import type { Page } from '@playwright/test';

import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  matchesCount,
  matchesEntries,
  openShareDialogAndGetShortUrl,
  openShortUrlInNewPage,
  openTextSearch,
  pickFromMatches,
  SEATTLE,
  test,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** The lists Best and All in the Matches menu. */

const tenant = getCurrentTenant();
const PAGE_SIZE = 100;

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
  await expect(page.getByTestId('matches-select')).toContainText(
    'All results',
    { timeout: SEARCH_NAV_TIMEOUT_MS },
  );
  await expect
    .poll(() => matchesCount(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
    .toBeGreaterThan(best);
}

async function mapResources(page: Page) {
  const resources = await page
    .getByTestId('map-point')
    .evaluateAll((points) =>
      points.map((point) => Number((point as HTMLElement).dataset.resources)),
    );
  return resources.reduce((sum, count) => sum + count, 0);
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

    // A partner wants a reloaded All list to stay All, also after a look at one service.
    test('All stays open after a reload and after Back from a service', async ({
      page,
    }) => {
      const best = await matchesCount(page);
      await pickFromMatches(page, /^All results/);
      await expectAllOpen(page, best);

      await page.reload();
      await expectAllOpen(page, best);

      await page.getByTestId('resource-link').first().click();
      await expect(page).not.toHaveURL(/\/search\?/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await page.goBack();
      await expectAllOpen(page, best);
    });

    // A person who shares the All list wants the other person to see All.
    test('a shared All list opens as All', async ({ page, context }) => {
      test.skip(width < 1280, 'the phone results page has no Share');
      const best = await matchesCount(page);
      await pickFromMatches(page, /^All results/);
      await expectAllOpen(page, best);

      const shared = await openShortUrlInNewPage(
        context,
        await openShareDialogAndGetShortUrl(page),
      );
      await expect(shared).toHaveURL(/[?&]relevance_cutoff=loose/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
    });

    // A person who read every Best result wants to reach the rest.
    test('the end of Best offers All', async ({ page }) => {
      const best = await matchesCount(page);
      await openTextSearch(page, 'food', {
        ...SEATTLE,
        page: String(Math.ceil(best / PAGE_SIZE)),
      });
      const end = page.getByTestId('end-of-best');
      await expect(async () => {
        await page.getByTestId('resource-link').last().scrollIntoViewIfNeeded();
        await page.mouse.wheel(0, 2000);
        await expect(end).toBeVisible({ timeout: 2000 });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS * 3 });
      await end.getByRole('button').click();
      await expectAllOpen(page, best);
    });
  });
}

// A person using the map wants every place of the All list on it, not only those of Best.
test('at 1280 the map holds more places for All than for Best', async ({
  page,
}) => {
  test.skip(!tenant.areaSearch, 'v2 tenants only');
  await openBest(page, 1280);
  await expect
    .poll(() => mapResources(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
    .toBeGreaterThan(0);
  const onBest = await mapResources(page);
  const best = await matchesCount(page);

  await pickFromMatches(page, /^All results/);
  await expectAllOpen(page, best);
  await expect
    .poll(() => mapResources(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
    .toBeGreaterThan(onBest);
});
