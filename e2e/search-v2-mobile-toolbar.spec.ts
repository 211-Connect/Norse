import type { Page } from '@playwright/test';

import { getCurrentTenant } from './fixtures/tenants';
import {
  cardIds,
  expect,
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
 * v2 results toolbar (12-17 answer 6 A): at 390 one Sort and filter button
 * (Sort has no control of its own); at 1280 two buttons, Sort and Filter,
 * beside Share. Skips for tenants without v2.
 */

test.skip(!isV2SearchEnabled(), 'This site runs v1 search');

const tenant = getCurrentTenant();
/** The phone Sort and filter button is h-7 with a 4 px tap ring (TAP_AREA_CLASS). */
const PHONE_TAP_AREA_PX = 36;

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

  test('one row: the results bar holds one Sort and filter button, Sort has no control of its own', async ({
    page,
  }) => {
    await openResults(page);
    const bar = page.getByTestId('results-bar');
    await expect(filterButton(page)).toBeVisible();
    await expect(filterButton(page)).toHaveText(/^Sort and filter/i);
    await expect(bar.getByRole('button')).toHaveCount(1);
    await expect(sortButton(page)).toHaveCount(0);
    await expect(page.getByTestId('more-tools')).toHaveCount(0);
    expect((await box(bar)).height).toBeLessThan(60);
    const dialog = page.getByRole('dialog');
    await expect(async () => {
      if ((await dialog.count()) === 0) await filterButton(page).click();
      await expect(dialog).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(dialog).toContainText(/sort by/i);
    await expect(dialog.getByRole('combobox')).toHaveCount(1);
  });

  test('the Sort and filter button is labelled, with a 28 px button and a 36 px tap area', async ({
    page,
  }) => {
    await openResults(page);
    await expect(filterButton(page)).toHaveAccessibleName(/sort and filter/i);
    await expect(filterButton(page).locator('svg').first()).toBeVisible();
    const b = await box(filterButton(page));
    expect(b.height).toBeGreaterThanOrEqual(24);
    expect(b.height).toBeLessThanOrEqual(40);
    const reach = (PHONE_TAP_AREA_PX - b.height) / 2 - 1;
    // The right and bottom edges sit against the bar edge, so only the left and top rings are open to a hit.
    const points = [
      { x: b.x - reach, y: b.y + b.height / 2 },
      { x: b.x + b.width / 2, y: b.y - reach },
    ];
    for (const point of points) {
      const hit = await filterButton(page).evaluate(
        (el, at) => el.contains(document.elementFromPoint(at.x, at.y)),
        point,
      );
      expect(hit, `Sort and filter at ${JSON.stringify(point)}`).toBe(true);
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

  test('Sort and Filter are two buttons beside Share; the one Sort and filter button is phone only', async ({
    page,
  }) => {
    await openResults(page);
    const bar = page.getByTestId('results-bar');
    await expect(bar.getByRole('combobox', { name: /sort/i })).toBeVisible();
    await expect(filterButton(page)).toHaveText(/^Filter/);
    await expect(
      page.getByRole('button', { name: /sort and filter/i }),
    ).toHaveCount(0);
    await expect(shareButton(page)).toBeVisible();
    await filterButton(page).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Filters');
    await expect(
      dialog.getByRole('combobox', { name: /sort by/i }),
    ).toHaveCount(0);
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
        const details = card.locator('a[href^="/search/"]').first();
        const visit = await details.getAttribute('href');
        expect.soft(visit).toMatch(/^\/search\/[^?]+/);
        await details.click();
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
      await expect(
        card.locator('a[href^="tel:"]').first(),
        'the phone link is a tel: link with digits',
      ).toHaveAttribute('href', /^tel:\+?[\d\-().\s%]+/);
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
      expect(left, 'website text opened a new tab').toBe(false);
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
      await expect(
        page
          .getByTestId('no-results-card')
          .getByRole('button', { name: /clear/i }),
        'one click clears the filter',
      ).toBeVisible();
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
