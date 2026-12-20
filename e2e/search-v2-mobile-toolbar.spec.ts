import type { Page } from '@playwright/test';

import { getCurrentTenant } from './fixtures/tenants';
import {
  cardIds,
  expect,
  expectKnownProductFault,
  expectWalkStateKept,
  fetchV2Answer,
  isV2SearchEnabled,
  LOCALE,
  openV2Results,
  readMatches,
  readViewOptions,
  resultCards,
  SEATTLE_ADDRESS,
  siteUrl,
  test,
  type V2Hit,
} from './helpers';
import {
  ASYNC_UI_TIMEOUT_MS,
  SEARCH_NAV_TIMEOUT_MS,
  STAYS_STILL_MS,
} from './timeouts';

/**
 * v2 results toolbar at 390: one row, pagination, then Sort, Matches and
 * Filter, a small gap, then Print and Share. Icons only, each with an aria-label, a
 * visible button of about 36 px and a 44 px tap area. At 1280 the toolbar
 * keeps its labelled Sort and has no toolbar Filter button. Skips for
 * tenants without v2.
 */

test.skip(!isV2SearchEnabled(), 'This site runs v1 search');

const tenant = getCurrentTenant();
const TAP_TARGET_PX = 44;

async function openResults(page: Page) {
  const query = new URLSearchParams({
    query: tenant.broadQuery,
    needs: 'N-FOD-01',
  });
  await page.goto(siteUrl(`${LOCALE}/search?${query}`), {
    waitUntil: 'domcontentloaded',
  });
  await expect(page.getByTestId('results-bar')).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

const toolbar = (page: Page) => page.locator('#search-container');
const sortButton = (page: Page) =>
  toolbar(page).getByRole('combobox', { name: /sort by/i });
const filterButton = (page: Page) => page.getByTestId('toolbar-filter');
const printButton = (page: Page) => page.getByTestId('print-directory-btn');
const shareButton = (page: Page) =>
  page.getByTestId('results-bar').getByRole('button', { name: /^share/i });

async function box(locator: ReturnType<Page['locator']>) {
  const b = await locator.boundingBox();
  if (!b) throw new Error('control has no box');
  return b;
}

test.describe('v2 results toolbar at 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('one row: pagination | Sort, Filter | gap | Print, Share', async ({
    page,
  }) => {
    await openResults(page);
    const controls = [
      sortButton(page),
      filterButton(page),
      printButton(page),
      shareButton(page),
    ];
    for (const control of controls) await expect(control).toBeVisible();
    await expect(
      toolbar(page).getByRole('combobox', { name: /matches/i }),
    ).toBeVisible();
    await expect(page.getByTestId('more-tools')).toHaveCount(0);

    const boxes = await Promise.all(controls.map(box));
    const centers = boxes.map((b) => b.y + b.height / 2);
    for (const c of centers) expect(Math.abs(c - centers[0])).toBeLessThan(4);
    for (let i = 1; i < boxes.length; i += 1) {
      expect(boxes[i].x).toBeGreaterThan(
        boxes[i - 1].x + boxes[i - 1].width - 1,
      );
    }
    const gap = (a: number, b: number) =>
      boxes[b].x - (boxes[a].x + boxes[a].width);
    expect(gap(1, 2)).toBeGreaterThan(gap(2, 3));
  });

  test('Filter, Print and Share: icons only, labelled, 36 px visible with a 44 px tap area', async ({
    page,
  }) => {
    await openResults(page);
    await expect(sortButton(page)).toHaveAccessibleName(/sort by/i);
    const named = [
      { control: filterButton(page), name: /filter/i },
      { control: printButton(page), name: /print/i },
      { control: shareButton(page), name: /share/i },
    ];
    for (const { control, name } of named) {
      await expect(control).toHaveAccessibleName(name);
      await expect(control.locator('svg').first()).toBeVisible();
      const b = await box(control);
      expect(b.width).toBeGreaterThanOrEqual(32);
      expect(b.width).toBeLessThanOrEqual(40);
      expect(b.height).toBeGreaterThanOrEqual(32);
      expect(b.height).toBeLessThanOrEqual(40);
      const reach = (TAP_TARGET_PX - b.width) / 2 - 2;
      const cy = b.y + b.height / 2;
      for (const x of [b.x - reach, b.x + b.width + reach]) {
        const hit = await control.evaluate(
          (el, point) =>
            el.contains(document.elementFromPoint(point.x, point.y)),
          { x, y: cy },
        );
        expect(hit, `${String(name)} at x=${x}`).toBe(true);
      }
    }
  });

  test('Filter opens the filter panel', async ({ page }) => {
    await openResults(page);
    await filterButton(page).click();
    await expect(page.locator('#filter-panel')).toBeVisible();
  });
});

test.describe('v2 results toolbar at 1280px', () => {
  test.use({ viewport: { width: 1280, height: 844 } });

  test('one Sort and filter button with Print and Share', async ({ page }) => {
    await openResults(page);
    await expect(sortButton(page)).toHaveCount(0);
    await expect(filterButton(page)).toHaveAccessibleName(/filter/i);
    await expect(printButton(page)).toBeVisible();
    await expect(shareButton(page)).toBeVisible();
    await filterButton(page).click();
    await expect(
      page.getByRole('dialog').getByRole('combobox', { name: /sort by/i }),
    ).toBeVisible();
  });
});

const WIDTHS = [
  { width: 390, height: 844 },
  { width: 1280, height: 844 },
];
const DISTANCE = /\d(\.\d+)?\s*mi/i;

const firstCard = (page: Page) => resultCards(page).first();
const openDetails = (page: Page) =>
  page.getByTestId('card-details').filter({ visible: true });
const filterPanel = (page: Page) => page.getByRole('dialog');
const cardText = (page: Page) =>
  firstCard(page).getByTestId('card-description');
const digits = (text: string) => text.replace(/\D/g, '');
const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function firstHit(page: Page): Promise<V2Hit> {
  const id = await firstCard(page).getAttribute('id');
  const hit = (await fetchV2Answer(page)).search.hits.hits.find(
    (candidate) => candidate._id === id,
  );
  expect(hit, 'the first card is in the API answer').toBeDefined();
  return hit!;
}

async function openFirstCard(page: Page) {
  await expect(async () => {
    if ((await openDetails(page).count()) === 0) await cardText(page).click();
    await expect(openDetails(page)).toHaveCount(1, { timeout: 2_000 });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
}

async function tickFirstFilter(page: Page) {
  await filterButton(page).click();
  const box = filterPanel(page).getByRole('checkbox').first();
  const described = await box.getAttribute('aria-describedby');
  const count = Number(
    digits(
      await page
        .locator(`[id="${described}"] [aria-hidden="true"]`)
        .innerText(),
    ),
  );
  await box.click();
  await expect(box).toBeChecked();
  return { box, count };
}

test.describe('v2 results: cards and toolbar (walk 6)', () => {
  for (const size of WIDTHS) {
    test.describe(`at ${size.width}`, () => {
      test.use({ viewport: size });

      test('6.1 a card opens in place, stays open on scroll and closes on a click', async ({
        page,
      }) => {
        await openV2Results(page, 'food');
        const path = new URL(page.url()).pathname;
        await openFirstCard(page);
        await page.mouse.wheel(0, 600);
        await page.waitForTimeout(STAYS_STILL_MS);
        await expect(openDetails(page)).toHaveCount(1);
        await cardText(page).click();
        await expect(openDetails(page)).toHaveCount(0);
        await openFirstCard(page);
        await expect(page).toHaveURL(/card=/);
        await page.mouse.click(2, size.height / 2);
        await expect(openDetails(page)).toHaveCount(0);
        expect(new URL(page.url()).pathname).toBe(path);
      });

      test('6.3 the card links carry the data of that service', async ({
        page,
      }) => {
        await openV2Results(page, 'food', {}, SEATTLE_ADDRESS);
        const hits = (await fetchV2Answer(page)).search.hits.hits;
        await expect(firstCard(page)).toBeVisible();
        const onPage = await cardIds(page);
        const hit = hits.find(
          (candidate) =>
            onPage.includes(candidate._id) &&
            candidate._source.phone &&
            candidate._source.url &&
            candidate._source.location?.physical_address?.address_1,
        )!;
        expect(
          hit,
          'a card on the page has a phone, a website and a street address',
        ).toBeTruthy();
        const phone = hit._source.phone!;
        const address = hit._source.location!.physical_address!.address_1!;
        const card = page.locator(`[id="${hit._id}"]`);
        await card.getByTestId('card-description').click();
        await expect(openDetails(page)).toHaveCount(1);
        const link = (name: RegExp) => card.getByRole('link', { name }).first();
        const call = await link(/^call /i).getAttribute('href');
        expect.soft(call).toMatch(/^tel:/);
        expect.soft(digits(phone)).toContain(digits(call ?? '').slice(-10));
        const directions = await link(/^directions /i).getAttribute('href');
        expect
          .soft(new URL(directions!).searchParams.get('destination'))
          .toContain(address);
        await expect
          .soft(link(/^website /i))
          .toHaveAttribute('href', hit._source.url!);
        const visit = await link(/^visit page/i).getAttribute('href');
        expect.soft(visit).toMatch(/^\/search\/.+/);
        await link(/^visit page/i).click();
        await expect(page).toHaveURL(new RegExp(escapeRegExp(visit!)), {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
        await expect(page.getByText(hit._source.name!).first()).toBeVisible({
          timeout: ASYNC_UI_TIMEOUT_MS,
        });
      });

      test('6.6 filters close both ways, narrow the list and clear', async ({
        page,
      }) => {
        await openV2Results(page, 'food', { needs: 'N-FOD-01' });
        await expect
          .poll(async () => (await readMatches(page)).view)
          .toBe('Food');
        const total = (await readViewOptions(page)).find(
          (option) => option.name === 'Food',
        )!.count;
        expect(total, 'the Food view has results').toBeGreaterThan(0);
        await expect
          .poll(async () => (await readMatches(page)).number)
          .toBe(total);
        await filterButton(page).click();
        await filterPanel(page)
          .getByRole('button', { name: /^close$/i })
          .click();
        await expect(filterPanel(page)).toHaveCount(0);
        await filterButton(page).click();
        await expect(filterPanel(page)).toBeVisible();
        if (size.width > 640) {
          await page.mouse.click(size.width - 2, size.height / 2);
        } else {
          await page.keyboard.press('Escape');
        }
        await expect(filterPanel(page)).toHaveCount(0);
        const { count } = await tickFirstFilter(page);
        expect(count, 'needs a filter that narrows').toBeLessThan(total);
        await expect
          .poll(async () => (await readMatches(page)).number, {
            timeout: ASYNC_UI_TIMEOUT_MS,
          })
          .toBe(count);
        await filterPanel(page)
          .getByRole('button', { name: /clear filters/i })
          .click();
        await expect
          .poll(async () => (await readMatches(page)).number, {
            timeout: ASYNC_UI_TIMEOUT_MS,
          })
          .toBe(total);
        const params = new URL(page.url()).searchParams;
        expect.soft(params.get('query')).toBe('food');
        expect.soft(params.get('needs')).toBe('N-FOD-01');
        expect.soft(params.get('coords')).toBe('-122.330286,47.603243');
      });

      test('results with everything set survive reload, Back, Forward and the link', async ({
        page,
      }) => {
        await openV2Results(page, 'food', {
          needs: 'N-FOD-01',
          urgency: 'U-1',
          sort: 'distance',
        });
        await expectWalkStateKept(page);
      });

      test('6.9 a heart survives a reload and can be taken back', async ({
        page,
      }) => {
        await openV2Results(page, 'food');
        const name = (await firstHit(page))._source.name!;
        const heart = () => firstCard(page).getByTestId('favorite-btn');
        await expect(heart()).toBeEnabled();
        const filledHeart = heart().locator('svg');
        await heart().click();
        await expect(filledHeart).toHaveClass(/fill-current/);
        await page.reload();
        await expect(filledHeart).toHaveClass(/fill-current/);
        await page.goto(siteUrl(`${LOCALE}/favorites/local`));
        await expect(page.getByText(name).first()).toBeVisible({
          timeout: ASYNC_UI_TIMEOUT_MS,
        });
        await page.getByTestId('remove-from-list-btn').first().click();
        await page.getByTestId('remove-from-current-list-confirm-btn').click();
        await expect(page.getByText(name)).toHaveCount(0, {
          timeout: ASYNC_UI_TIMEOUT_MS,
        });
      });
    });
  }

  test.describe('at 1280 only', () => {
    test.use({ viewport: WIDTHS[1] });

    test('6.2 a click on card text does not leave the page and the phone link is a tel: link', async ({
      page,
      context,
    }) => {
      await openV2Results(page, 'food');
      const card = firstCard(page);
      const path = new URL(page.url()).pathname;
      await card.getByTestId('card-description').click();
      await expect(openDetails(page)).toHaveCount(1);
      await card.locator('a[href^="tel:"]').first().click();
      await page.waitForTimeout(STAYS_STILL_MS);
      await expect(page).toHaveURL(new RegExp(`${escapeRegExp(path)}\\?`));
      expect(context.pages()).toHaveLength(1);
    });

    test('6.2b a click on the website text does not leave the page', async ({
      page,
      context,
    }) => {
      await openV2Results(page, 'food');
      const appOrigin = new URL(page.url()).origin;
      await context.route(
        (url) => url.origin !== appOrigin,
        (route) => route.abort(),
      );
      const text = firstCard(page).getByRole('link', { name: /^website: /i });
      await expect(text).toBeVisible();
      const opened = context
        .waitForEvent('page', { timeout: 3000 })
        .then(() => true)
        .catch(() => false);
      await text.click();
      const left = await opened;
      await expectKnownProductFault(
        () => expect(left, 'website text opened a new tab').toBe(false),
        'known-failures-1218 #8: the website text on a card opens a new tab (N29, row 6.2)',
        /website text opened a new tab/,
      );
    });

    test('6.4 every card with an address shows its distance', async ({
      page,
    }) => {
      await openV2Results(page, 'food', {}, SEATTLE_ADDRESS);
      const hits = (await fetchV2Answer(page)).search.hits.hits;
      const ids = await cardIds(page);
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) {
        const hit = hits.find((candidate) => candidate._id === id);
        if (!hit) continue;
        const card = page.locator(`[id="${id}"]`);
        if (!hit._source.location?.point) {
          await expect.soft(card).not.toContainText(DISTANCE);
        } else {
          await expect.soft(card, hit._source.name).toContainText(DISTANCE);
        }
      }
      expect(
        ids.filter((id) => hits.some((hit) => hit._id === id)).length,
      ).toBeGreaterThan(10);
    });

    test('6.5 a folded card opens as many rows as it says', async ({
      page,
    }) => {
      await openV2Results(page, 'food');
      const fold = page.getByTestId('fold-locations').first();
      const toggle = fold.getByRole('button');
      const said = Number(digits(await toggle.innerText()));
      expect(said).toBeGreaterThan(0);
      await toggle.click();
      const list = await toggle.getAttribute('aria-controls');
      await expect(page.locator(`[id="${list}"] > li`)).toHaveCount(said);
    });

    async function emptyTheFilteredList(page: Page) {
      await openV2Results(page, 'food', { needs: 'N-FOD-01' });
      const answer = await fetchV2Answer(page);
      await filterButton(page).click();
      const box = filterPanel(page).getByRole('checkbox').first();
      await expect(box).toBeVisible();
      let emptied = 0;
      await page.route('**/api/v2-search?*', async (route) => {
        emptied += 1;
        await route.fulfill({
          json: {
            ...answer,
            search: {
              ...answer.search,
              hits: { ...answer.search.hits, total: { value: 0 }, hits: [] },
            },
          },
        });
      });
      await box.click();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('no-results-card')).toBeVisible({
        timeout: ASYNC_UI_TIMEOUT_MS,
      });
      expect(emptied).toBeGreaterThan(0);
    }

    test('6.7 a filter that leaves nothing says so', async ({ page }) => {
      await emptyTheFilteredList(page);
      await expect(page.getByTestId('no-results-card')).toBeVisible();
    });

    test('6.7b the empty state after a filter has a control that clears it', async ({
      page,
    }) => {
      await emptyTheFilteredList(page);
      await expectKnownProductFault(
        () =>
          expect(
            page
              .getByTestId('no-results-card')
              .getByRole('button', { name: /clear/i }),
            'one click clears the filter',
          ).toBeVisible(),
        'known-failures-1218 #9: the empty state after a filter has no control that clears it (row 6.7)',
        /one click clears the filter/,
      );
    });

    test('6.8 Print offers its formats and opens a document', async ({
      page,
      context,
    }) => {
      await openV2Results(page, 'food');
      await printButton(page).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      const [document] = await Promise.all([
        context.waitForEvent('page', { timeout: ASYNC_UI_TIMEOUT_MS }),
        dialog.getByRole('button', { name: /print/i }).last().click(),
      ]);
      await expect(document).toHaveURL(/^blob:/, {
        timeout: ASYNC_UI_TIMEOUT_MS,
      });
    });
  });
});
