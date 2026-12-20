import type { Page } from '@playwright/test';

import { getCurrentTenant } from './fixtures/tenants';
import {
  answerFirstOption,
  cardIds,
  chooseView,
  expect,
  expectKnownProductFault,
  fetchV2Answer,
  getSearchMap,
  isV2SearchEnabled,
  matchesControl,
  openFilterGroups,
  openV2Results,
  readMatches,
  readViewOptions,
  SEATTLE_ADDRESS,
  test,
  waitForMapPinsLoaded,
  resultCards,
} from './helpers';
import { ASYNC_UI_TIMEOUT_MS, STAYS_STILL_MS } from './timeouts';

const tenant = getCurrentTenant();
test.skip(!isV2SearchEnabled(), 'This site runs v1 search');

const WIDTHS = [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
];
const SCROLLED_CARDS = 20;

async function watchMapMoves(page: Page) {
  await expect
    .poll(() =>
      getSearchMap(page).evaluate(
        (root) =>
          root.matches('[data-map-center]') ||
          !!root.querySelector('[data-map-center]'),
      ),
    )
    .toBe(true);
  await getSearchMap(page).evaluate((root) => {
    const map = root.matches('[data-map-center]')
      ? root
      : root.querySelector('[data-map-center]')!;
    (window as any).__moves = 0;
    new MutationObserver((records) => {
      for (const record of records) {
        const now = map.getAttribute(record.attributeName!);
        if (now !== record.oldValue) (window as any).__moves += 1;
      }
    }).observe(map, {
      attributeFilter: ['data-map-center'],
      attributeOldValue: true,
    });
  });
}

const moves = (page: Page) =>
  page.evaluate(() => (window as any).__moves as number);

async function openMappedResults(page: Page) {
  await page.setViewportSize(WIDTHS[1]);
  await openV2Results(page, tenant.broadQuery);
  await waitForMapPinsLoaded(page);
  await watchMapMoves(page);
}

test.describe('v2 results: calm map', () => {
  test('a fast scroll over the cards never moves the map', async ({ page }) => {
    await openMappedResults(page);
    await expect(resultCards(page).first()).toBeVisible();
    const box = (await resultCards(page).first().boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let step = 0; step < SCROLLED_CARDS; step++) {
      await page.mouse.wheel(0, box.height);
    }
    await page.waitForTimeout(STAYS_STILL_MS);
    expect(await moves(page)).toBe(0);
  });

  test('a resting hover does not move the map and a card click does', async ({
    page,
  }) => {
    await openMappedResults(page);
    await expect
      .poll(() => resultCards(page).count(), {
        message: `needs more than ${SCROLLED_CARDS} cards`,
      })
      .toBeGreaterThan(SCROLLED_CARDS);
    await resultCards(page).nth(SCROLLED_CARDS).hover();
    await page.waitForTimeout(STAYS_STILL_MS);
    expect(await moves(page)).toBe(0);
    await resultCards(page)
      .nth(SCROLLED_CARDS)
      .click({ position: { x: 4, y: 4 } });
    await expect.poll(() => moves(page)).toBeGreaterThan(0);
  });
});

const TWO_KINDS = { needs: 'N-FOD-01,N-HOU-02' };
const ALL_NEEDS_MIN = 10;
const ALL_NEEDS_TOP_RANK = 5;

const inArea = (needs: string[] | undefined, area: string) =>
  !!needs?.some((code) => code === area || code.startsWith(`${area}-`));

test.describe('v2 results: Matches and counts (walk 5)', () => {
  for (const size of WIDTHS) {
    test.describe(`at ${size.width}`, () => {
      test.use({ viewport: size });

      test('5.1 one view is plain text with the API total', async ({
        page,
      }) => {
        await openV2Results(page, 'food');
        const answer = await fetchV2Answer(page);
        expect(
          answer.search.hits.total.value,
          'live search for food has results',
        ).toBeGreaterThan(0);
        await expect(matchesControl(page).getByRole('combobox')).toHaveCount(0);
        await expect
          .poll(() => readMatches(page))
          .toEqual({
            view: 'All results',
            number: answer.search.hits.total.value,
          });
      });

      test('5.2 two needs list All results, All needs, then each need', async ({
        page,
      }) => {
        await openV2Results(page, 'food and rent', TWO_KINDS);
        const options = await readViewOptions(page);
        expect(options.map((option) => option.name)).toEqual([
          'All results',
          'All needs',
          'Food',
          'Housing',
        ]);
      });
    });
  }

  test.describe('at 1280 only', () => {
    test.use({ viewport: WIDTHS[1] });

    test('5.3 each need view shows its own count and only its services', async ({
      page,
    }) => {
      await openV2Results(page, 'food and rent', TWO_KINDS);
      const answer = await fetchV2Answer(page, { tabs: 'need' });
      const hits = answer.search.hits.hits;
      expect(hits.length, 'live search has hits').toBeGreaterThan(0);
      const options = await readViewOptions(page);
      const views = [
        { name: 'All needs', key: 'all_needs' },
        { name: 'Food', key: 'N-FOD' },
        { name: 'Housing', key: 'N-HOU' },
      ];
      for (const { name, key } of views) {
        await test.step(name, async () => {
          const wanted = answer.need_tabs?.find((tab) => tab.key === key)?.ids;
          expect(wanted, `${name}: the API sends the tab ${key}`).toBeTruthy();
          await chooseView(page, name);
          const count = options.find((option) => option.name === name)!.count;
          expect(count, `${name}: option count`).toBeGreaterThan(0);
          await expect
            .poll(async () => (await readMatches(page)).number, {
              message: `${name}: control against the option count`,
            })
            .toBe(count);
          await expect
            .poll(
              async () => {
                await resultCards(page).last().scrollIntoViewIfNeeded();
                return (await cardIds(page)).length;
              },
              { message: `${name}: cards against the option count` },
            )
            .toBe(count);
          const extra = (await cardIds(page)).filter(
            (id) => !wanted!.includes(id),
          );
          const entries = extra.map((id) => {
            const hit = hits.find((candidate) => candidate._id === id);
            return hit
              ? {
                  id,
                  name: hit._source.name,
                  matched_needs: hit.matched_needs,
                }
              : { id, hit: 'not in search.hits.hits' };
          });
          expect(
            extra,
            `${name}: cards outside the API tab ${key}: ${JSON.stringify(entries)}`,
          ).toEqual([]);
        });
      }
    });

    test('5.3b the control shows the API total', async ({ page }) => {
      await openV2Results(page, 'food and rent', TWO_KINDS);
      const total = (await fetchV2Answer(page)).search.hits.total.value;
      expect(total, 'needs a search with more than one page').toBeGreaterThan(
        100,
      );
      await chooseView(page, 'All results');
      await expect
        .poll(async () => (await readMatches(page)).number)
        .toBe(total);
    });

    test('5.3c the All results option shows the same number as the control', async ({
      page,
    }) => {
      await openV2Results(page, 'food and rent', TWO_KINDS);
      await chooseView(page, 'All results');
      const { number } = await readMatches(page);
      const [all] = await readViewOptions(page);
      expect(all.count, 'All results option has a count').toBeGreaterThan(0);
      await expectKnownProductFault(
        () =>
          expect(all.count, 'All results option against the control').toBe(
            number,
          ),
        'known-failures-1218 #6: the All results option shows the loaded count, the control shows the API total',
        /All results option against the control/,
      );
    });

    test('5.4 the view that opens follows the All needs rule', async ({
      page,
    }) => {
      await openV2Results(page, 'food and rent', TWO_KINDS);
      const hits = (await fetchV2Answer(page)).search.hits.hits;
      expect(hits.length, 'live search has hits').toBeGreaterThan(0);
      const both = hits.map(
        (hit) =>
          inArea(hit.matched_needs, 'N-FOD') &&
          inArea(hit.matched_needs, 'N-HOU'),
      );
      const opensAllNeeds =
        both.filter(Boolean).length > ALL_NEEDS_MIN &&
        both.indexOf(true) < ALL_NEEDS_TOP_RANK;
      await expect
        .poll(async () => (await readMatches(page)).view)
        .toBe(opensAllNeeds ? 'All needs' : 'All results');
    });

    test('5.5 one need: an answered kind switches the view to that need', async ({
      page,
    }) => {
      await openV2Results(page, 'food');
      await answerFirstOption(page);
      await expect
        .poll(async () => (await readMatches(page)).view)
        .toBe('Food');
    });

    test('5.5b two needs: answering only Food narrows the search', async ({
      page,
    }) => {
      await openV2Results(page, 'food and rent');
      await answerFirstOption(page);
      await expect(page).toHaveURL(/needs=N-FOD/);
      const answer = await fetchV2Answer(page);
      expect(answer.search.hits.total.value).toBeGreaterThan(0);
      await expect
        .poll(async () => (await readMatches(page)).number)
        .toBeGreaterThan(0);
    });

    test('5.5c two needs: answering only Food does not switch to Food', async ({
      page,
    }) => {
      await openV2Results(page, 'food and rent');
      await answerFirstOption(page);
      await expect(page).toHaveURL(/needs=N-FOD/);
      await expect
        .poll(async () => (await readMatches(page)).number)
        .toBeGreaterThan(0);
      await expectKnownProductFault(
        async () =>
          expect((await readMatches(page)).view, 'view after one of two').toBe(
            'All results',
          ),
        'known-failures-1218 #7: answering only Food on "food and rent" switches the view to Food (12-14 rule)',
        /view after one of two[\s\S]*Received: +"Food"/,
      );
    });

    test('5.6 a new query drops answers and urgency and keeps place and filter', async ({
      page,
    }) => {
      await openV2Results(page, 'food', { needs: 'N-FOD-01', urgency: 'U-1' });
      const filters = () =>
        [...new URL(page.url()).searchParams]
          .filter(([key]) => key.startsWith('filters'))
          .map(([key, value]) => `${key}=${value}`)
          .sort();
      await page
        .getByTestId('toolbar-filter')
        .filter({ visible: true })
        .click();
      await openFilterGroups(page);
      await page.getByRole('dialog').getByRole('checkbox').first().click();
      await expect.poll(() => filters().length).toBeGreaterThan(0);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      const ticked = filters();
      const box = page.getByRole('textbox').filter({ visible: true }).first();
      await box.click();
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type('diapers');
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/query=diapers/, {
        timeout: ASYNC_UI_TIMEOUT_MS,
      });
      const params = new URL(page.url()).searchParams;
      expect.soft(params.get('needs')).toBeNull();
      expect.soft(params.get('urgency')).toBeNull();
      expect.soft(params.get('need_tab')).toBeNull();
      expect.soft(params.get('coords')).toBe('-122.330286,47.603243');
      expect.soft(filters(), 'the filter stays').toEqual(ticked);
      await expect(
        page
          .getByRole('button', { name: /change location: seattle/i })
          .filter({ visible: true })
          .first(),
        'the page still shows the place',
      ).toBeVisible();
    });

    test('5.8 nearest first with an address is not empty when best match is not', async ({
      page,
    }) => {
      await openV2Results(page, 'food', {}, SEATTLE_ADDRESS);
      const best = (await fetchV2Answer(page)).search.hits.total.value;
      expect(best, 'live search for food has results').toBeGreaterThan(0);
      await openV2Results(page, 'food', { sort: 'distance' }, SEATTLE_ADDRESS);
      await expect
        .poll(async () => (await readMatches(page)).number)
        .toBeGreaterThan(0);
      await expect
        .poll(async () => (await cardIds(page)).length)
        .toBeGreaterThan(0);
    });
  });
});
