import type { Page } from '@playwright/test';

import {
  expect,
  getSearchMapNumber,
  matchesCount,
  matchesEntries,
  openShareDialogAndGetShortUrl,
  openShortUrlInNewPage,
  openTextSearch,
  pickFromMatches,
  scrollToListEnd,
  SEATTLE,
  test,
  textCoveredByJump,
  hasWashingtonV2Data,
  waitForMapPinsLoaded,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** The lists Best and All in the Matches menu. */

const PAGE_SIZE = 100;

async function openBest(
  page: Page,
  width: number,
  query = 'food',
  params: Record<string, string> = SEATTLE,
) {
  await page.setViewportSize({ width, height: 900 });
  await openTextSearch(page, query, params);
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

async function shownPlaces(page: Page) {
  await waitForMapPinsLoaded(page);
  return getSearchMapNumber(page, 'data-shown-places');
}

async function openEndOfBest(
  page: Page,
  best: number,
  query = 'food',
  params: Record<string, string> = SEATTLE,
) {
  await openTextSearch(page, query, {
    ...params,
    page: String(Math.ceil(best / PAGE_SIZE)),
  });
  const end = page.getByTestId('end-of-best');
  await expect(async () => {
    await page.getByTestId('resource-link').last().scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 2000);
    await expect(end).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS * 3 });
  return end;
}

for (const width of [390, 834, 1280]) {
  // A person at the end of Best reads the end line and presses All results, with
  // Jump to top still there and over no words.
  test(`at ${width} Jump to top covers nothing at the end of Best`, async ({
    page,
  }) => {
    test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
    // A Best list on one page, long enough that Jump to top shows at its end.
    const near = {
      location: SEATTLE.location,
      coords: SEATTLE.coords,
      distance: '10',
    };
    await openBest(page, width, 'diapers', near);
    await openEndOfBest(page, await matchesCount(page), 'diapers', near);
    await scrollToListEnd(page);
    await expect(page.getByTestId('jump-to-top')).toBeInViewport({ ratio: 1 });
    await expect.poll(() => textCoveredByJump(page)).toEqual([]);
  });
}

for (const width of [390, 1280]) {
  test.describe(`at ${width}`, () => {
    test.beforeEach(async ({ page }) => {
      test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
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
      await expectAllOpen(shared, best);
    });

    // A person who read every Best result wants to reach the rest.
    test('the end of Best offers All', async ({ page }) => {
      const best = await matchesCount(page);
      const end = await openEndOfBest(page, best);
      await expect(end.locator('p')).toContainText(
        best.toLocaleString('en-US'),
      );
      await end.getByRole('button').click();
      await expectAllOpen(page, best);
    });
  });
}

for (const width of [390, 1280]) {
  // A person whose words match little and who picked a topic can still switch lists from the count.
  test(`at ${width} weak words with a picked need offer Best and All results`, async ({
    page,
  }) => {
    test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
    await page.setViewportSize({ width, height: 900 });
    await openTextSearch(page, 'purple elephant lessons', {
      ...SEATTLE,
      needs: 'N-FOD',
    });
    await expect(page.getByTestId('resource-link').first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    expect(await matchesEntries(page)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^Best\b/),
        expect.stringMatching(/^All results\b/),
      ]),
    );
  });

  // A person looking at one organization sees one honest choice behind the count, not plain text.
  test(`at ${width} one organization has the single entry All results`, async ({
    page,
  }) => {
    test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
    await page.setViewportSize({ width, height: 900 });
    await openTextSearch(page, 'salvation army yakima', {
      location: 'Yakima, Washington',
      coords: '-120.5059,46.6021',
      organization_name: 'Salvation Army',
    });
    await expect(page.getByTestId('resource-link').first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    expect(await matchesEntries(page)).toEqual([
      expect.stringMatching(/^All results \([\d,]+\)$/),
    ]);
    await expect(page.getByTestId('end-of-best')).toHaveCount(0);
  });
}

const rowIds = (page: Page) =>
  page
    .getByTestId('result-rank')
    .evaluateAll((ranks) => ranks.map((rank) => rank.closest('[id]')!.id));

async function scrollThroughBest(page: Page) {
  const end = page.getByTestId('end-of-best');
  await expect(async () => {
    await page.getByTestId('resource-link').last().scrollIntoViewIfNeeded();
    await expect(end).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS * 3 });
  await end.getByRole('button').scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  return end.getByRole('button');
}

const SLOW_ANSWER_MS = 2500;
const ALL_CALL = /\/api\/v2-search\?.*relevance_cutoff=loose/;

for (const width of [390, 834, 1280]) {
  for (const query of ['help with rent', 'housing']) {
    // A person at the end of Best asks for the rest and goes on reading there:
    // the rows they read stay, also while a slow answer is on its way.
    test(`at ${width} All results opens below the last Best row (${query})`, async ({
      page,
    }) => {
      test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
      await page.route(ALL_CALL, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, SLOW_ANSWER_MS));
        await route.continue();
      });
      await openBest(page, width, query);
      const showAll = await scrollThroughBest(page);
      const best = await rowIds(page);
      const lastRow = page.locator(`[id="${best.at(-1)}"]`);
      const topOf = async () => (await lastRow.boundingBox())?.y;
      await showAll.click();
      const place = (await topOf())!;
      const places: (number | undefined)[] = [];
      await expect(async () => {
        places.push(await topOf());
        expect((await rowIds(page)).length).toBeGreaterThan(best.length);
      }).toPass({ intervals: [100], timeout: SEARCH_NAV_TIMEOUT_MS });
      await page.waitForTimeout(500);
      places.push(await topOf());
      for (const top of places) {
        expect(Math.abs((top ?? Infinity) - place)).toBeLessThan(5);
      }
      expect((await rowIds(page)).slice(0, best.length)).toEqual(best);
      await expect(page).toHaveURL(/[?&]relevance_cutoff=loose/);
    });
  }
}

// A person whose All answer fails keeps the services they have, reads that the
// rest did not load, and can press again.
test('at 390 a failed All keeps the Best rows', async ({ page }) => {
  test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
  await page.route(ALL_CALL, (route) => route.fulfill({ status: 500 }));
  await openBest(page, 390, 'help with rent');
  const showAll = await scrollThroughBest(page);
  const best = await rowIds(page);
  await showAll.click();
  const end = page.getByTestId('end-of-best');
  await expect(end.getByRole('status')).toHaveText(
    'More results did not load.',
    { timeout: SEARCH_NAV_TIMEOUT_MS },
  );
  expect(await rowIds(page)).toEqual(best);
  await page.unroute(ALL_CALL);
  await showAll.click();
  await expectAllOpen(page, best.length);
});

for (const width of [390, 834, 1024, 1280]) {
  // A person whose filter matches nothing in Best reads once that nothing was
  // found, and can still open All results, where a match may be.
  test(`at ${width} an empty Best says so once and still offers All`, async ({
    page,
  }) => {
    test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
    await page.setViewportSize({ width, height: 900 });
    await openTextSearch(page, 'food', {
      location: 'Yakima, Washington',
      coords: '-120.5059,46.6021',
      'filters[languages]': 'No such language',
    });
    await expect(page.getByTestId('no-results-card')).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    const end = page.getByTestId('end-of-best');
    const showAll = end.getByRole('button');
    await expect(showAll).toBeVisible();
    await expect(end).toHaveText((await showAll.textContent())!);
    await showAll.click();
    await expect(page).toHaveURL(/[?&]relevance_cutoff=loose/, {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
  });
}

// A person using the map wants every place of the All list on it, not only those of Best.
test('at 1280 the map holds more places for All than for Best', async ({
  page,
}) => {
  test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
  await openBest(page, 1280);
  await expect
    .poll(() => shownPlaces(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
    .toBeGreaterThan(0);
  const onBest = await shownPlaces(page);
  const best = await matchesCount(page);

  await pickFromMatches(page, /^All results/);
  await expectAllOpen(page, best);
  await expect
    .poll(() => shownPlaces(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
    .toBeGreaterThan(onBest);
});
