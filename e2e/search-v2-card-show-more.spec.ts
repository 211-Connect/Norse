import type { Locator, Page } from '@playwright/test';

import {
  expect,
  hasWashingtonV2Data,
  LOCALE,
  openTextSearch,
  SEATTLE,
  test,
  v2Url,
  waitForSearchResultsSettled,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * A v2 result card is short: description, eligibility and hours, then More info,
 * Details Page and Share. Everything else opens below that row.
 */

const WIDTHS = [390, 834, 1024, 1280];

const openIn = (page: Page, locale: string, query: string) =>
  page.goto(
    v2Url('search', { query, query_type: 'text', ...SEATTLE }).replace(
      `/${LOCALE}/`,
      `/${locale}/`,
    ),
  );

async function openSearch(page: Page, width: number, locale = LOCALE) {
  await page.setViewportSize({ width, height: 900 });
  await openIn(page, locale, 'food');
  await waitForSearchResultsSettled(page);
  await expect(page.getByTestId('card-description').first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await waitForCardsToStopMoving(page);
}

async function waitForCardsToStopMoving(page: Page) {
  let last: number | undefined;
  await expect
    .poll(
      async () => {
        const before = last;
        last = (await page.locator('[data-card-toggle]').nth(1).boundingBox())
          ?.y;
        return last !== undefined && last === before;
      },
      { intervals: [500], timeout: SEARCH_NAV_TIMEOUT_MS },
    )
    .toBe(true);
}

const cardAt = (page: Page, index: number) =>
  page
    .getByTestId('card-description')
    .nth(index)
    .locator('xpath=ancestor::*[@data-search-result][1]');

const moreInfo = (card: Locator) => card.locator('[data-card-toggle]');

const hiddenText = (card: Locator) =>
  card
    .locator('.card-clamp')
    .evaluateAll((texts) =>
      texts.reduce(
        (sum, text) =>
          sum + Math.max(0, text.scrollHeight - text.clientHeight - 1),
        0,
      ),
    );

const firstCutCard = (page: Page) =>
  page
    .locator('[data-search-result]')
    .evaluateAll((cards) =>
      cards.findIndex((card) =>
        [...card.querySelectorAll('.card-clamp')].some(
          (text) => text.scrollHeight > text.clientHeight + 1,
        ),
      ),
    );

const topOf = async (locator: Locator) => (await locator.boundingBox())!.y;

const linesOf = (card: Locator, testId: string) =>
  card
    .getByTestId(testId)
    .locator('.card-clamp')
    .evaluate((text) =>
      Math.round(
        text.clientHeight / parseFloat(getComputedStyle(text).lineHeight),
      ),
    );

test.beforeEach(() => {
  test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
});

for (const width of WIDTHS) {
  test.describe(`result card at ${width}`, () => {
    // A person comparing services wants a short card with one row of choices, so
    // that they can scan many cards before they open one.
    test('a closed card is short and has one row of three choices', async ({
      page,
    }) => {
      await openSearch(page, width);
      const card = cardAt(page, 0);
      await expect(card.getByTestId('card-share')).toBeVisible();
      await expect(
        card.getByRole('link', { name: /^Details Page/ }),
      ).toBeVisible();
      await expect
        .poll(
          () =>
            card.getByTestId('card-actions').evaluate((row) => {
              const tops = [...row.querySelectorAll('a, button')].map(
                (choice) => choice.getBoundingClientRect().top,
              );
              return {
                choices: tops.length,
                oneRow: Math.max(...tops) - Math.min(...tops) < 2,
              };
            }),
          { message: 'three choices in one row' },
        )
        .toEqual({ choices: 3, oneRow: true });
      await expect(moreInfo(card)).toContainText('More info');
      await expect(card.locator('a[href^="tel:"]:visible')).toHaveCount(0);
      await expect(
        card.locator('[data-component-id="categories"]:visible'),
      ).toHaveCount(0);
      expect(await linesOf(card, 'card-description')).toBeLessThanOrEqual(4);
    });

    // A person who presses More info wants the rest right under the button,
    // without losing their place, and only one card open at a time.
    test('More info opens below a button that stays where it was pressed', async ({
      page,
    }) => {
      await openSearch(page, width);
      const first = cardAt(page, 0);
      const second = cardAt(page, 1);
      await moreInfo(first).click();
      await expect(first.getByTestId('card-details')).toBeVisible();

      await second
        .getByTestId('resource-link')
        .first()
        .evaluate((title) =>
          title.scrollIntoView({ block: 'center', behavior: 'instant' }),
        );
      await moreInfo(second).evaluate((button) =>
        button.addEventListener(
          'pointerdown',
          () => {
            button.dataset.pressedAt = String(
              button.getBoundingClientRect().top,
            );
          },
          { once: true },
        ),
      );
      await moreInfo(second).click();
      await expect(second.getByTestId('card-details')).toBeVisible();
      await expect(first.getByTestId('card-details')).toHaveCount(0);
      const pressedAt = Number(
        await moreInfo(second).getAttribute('data-pressed-at'),
      );
      expect(
        Math.abs((await topOf(moreInfo(second))) - pressedAt),
      ).toBeLessThan(2);
      await expect(moreInfo(second)).toContainText('Less info');

      const details = second.getByTestId('card-details');
      expect(await topOf(details)).toBeGreaterThan(pressedAt);
      await expect(details.locator('a[href^="tel:"]')).toBeVisible();
      await expect(details).toContainText("What's Here");

      await moreInfo(second).click();
      await expect(second.getByTestId('card-details')).toHaveCount(0);
    });
  });
}

// A person who presses More info wants the whole description and eligibility at
// once, without hunting for a second Show more.
for (const width of [390, 768, 834, 1024, 1180, 1280]) {
  for (const locale of [LOCALE, 'es']) {
    test(`at ${width} ${locale} More info shows the whole text and Less info cuts it again`, async ({
      page,
    }) => {
      await openSearch(page, width, locale);
      await expect(
        page.locator(
          '[data-testid="card-description-toggle"], [data-testid="card-eligibility-toggle"]',
        ),
      ).toHaveCount(0);
      const card = page
        .locator('[data-search-result]')
        .nth(await firstCutCard(page));
      await expect(card).toBeVisible();
      const hidden = () => hiddenText(card);
      expect(await hidden()).toBeGreaterThan(0);
      await moreInfo(card).click();
      await expect.poll(hidden).toBe(0);
      await moreInfo(card).click();
      await expect.poll(hidden).toBeGreaterThan(0);
    });
  }
}

// A person in a crisis on a phone reads the whole name of the line at a glance.
for (const locale of [LOCALE, 'es']) {
  test(`at 390 ${locale} a crisis card title takes two lines at most`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await openIn(page, locale, 'suicide crisis line');
    const title = page
      .locator('[data-search-result]', {
        has: page.getByTestId('crisis-service-label'),
      })
      .first()
      .getByTestId('resource-link');
    await expect(title).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    const lines = await title.evaluate((node) => ({
      lines: Math.round(
        node.getBoundingClientRect().height /
          parseFloat(getComputedStyle(node).lineHeight),
      ),
      cut: node.scrollHeight > node.clientHeight + 1,
    }));
    expect(lines.lines).toBeLessThanOrEqual(2);
    expect(lines.cut).toBe(false);
  });
}

const WITH_BAR_WIDTHS = [768, 834, 1024, 1180];

const coveredPartOfTitle = (card: Locator) =>
  card
    .getByTestId('resource-link')
    .first()
    .evaluate((title) => {
      const { left, top, bottom } = title.getClientRects()[0];
      return [top + 1, bottom - 1].filter((y) => {
        const seen = document.elementFromPoint(left + 4, y);
        return !seen || !title.contains(seen);
      }).length;
    });

const mostCutCard = (page: Page) =>
  page.locator('[data-search-result]').evaluateAll((cards) => {
    const cut = cards.map((card) =>
      [...card.querySelectorAll('.card-clamp')].reduce(
        (sum, text) => sum + text.scrollHeight - text.clientHeight,
        0,
      ),
    );
    return cut.indexOf(Math.max(...cut));
  });

const scrollUntilTitleIsAtTheTop = (card: Locator) =>
  card
    .getByTestId('resource-link')
    .first()
    .evaluate((title) => {
      const list = title.closest('#search-container');
      const inner = list && list.scrollHeight > list.clientHeight ? list : null;
      const move = (by: number) => {
        if (inner) inner.scrollTop += by;
        else window.scrollBy(0, by);
      };
      const covered = () => {
        const { left, top } = title.getClientRects()[0];
        const seen = document.elementFromPoint(left + 4, top + 1);
        return !seen || !title.contains(seen);
      };
      move(
        title.getBoundingClientRect().top -
          (inner ? inner.getBoundingClientRect().top : 0),
      );
      for (let step = 0; step < 100 && covered(); step += 1) move(-4);
    });

const scrollUntilHalfTheTitleIsCovered = (card: Locator) =>
  card
    .getByTestId('resource-link')
    .first()
    .evaluate((title) => {
      const list = title.closest('#search-container');
      const by = title.getBoundingClientRect().height / 2;
      if (list && list.scrollHeight > list.clientHeight) list.scrollTop += by;
      else window.scrollBy(0, by);
    });

for (const width of WITH_BAR_WIDTHS) {
  for (const locale of ['en', 'es']) {
    // A person who opens a card under the question bar still sees which service
    // they opened. The bar used to cover the title after More info.
    test(`at ${width} ${locale} the title stays in view after More info`, async ({
      page,
    }) => {
      await openSearch(page, width, locale);
      const card = cardAt(page, await mostCutCard(page));
      await moreInfo(card).scrollIntoViewIfNeeded();
      await scrollUntilTitleIsAtTheTop(card);
      await page.waitForTimeout(800);
      await scrollUntilTitleIsAtTheTop(card);
      await expect.poll(() => coveredPartOfTitle(card)).toBe(0);
      await moreInfo(card).click();
      await expect(moreInfo(card)).toHaveAttribute('aria-expanded', 'true');
      await page.waitForTimeout(1500);
      expect(await coveredPartOfTitle(card)).toBe(0);

      await moreInfo(card).click();
      await scrollUntilTitleIsAtTheTop(card);
      await page.waitForTimeout(800);
      await scrollUntilTitleIsAtTheTop(card);
      await scrollUntilHalfTheTitleIsCovered(card);
      await page.waitForTimeout(800);
      await moreInfo(card).click();
      await page.waitForTimeout(1500);
      expect(await coveredPartOfTitle(card)).toBe(0);
    });
  }
}

// A person who wants to send a service to someone wants a link to that service,
// not to their whole list of results.
test('Share copies the link of that service on a computer', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSearch(page, 1280);
  const card = cardAt(page, 0);
  const href = await card
    .getByRole('link', { name: /^Details Page/ })
    .evaluate((link: HTMLAnchorElement) => link.href);
  await card.getByTestId('card-share').click();
  await expect(card.getByTestId('card-share')).toContainText('Link copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(href);
});

// A person in a crisis must see the number to call without opening anything.
test('a crisis result card shows its phone number while closed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await openTextSearch(page, 'i want to kill myself', SEATTLE);
  const card = page
    .locator('[data-search-result]', {
      has: page.getByTestId('crisis-service-label'),
    })
    .first();
  await expect(card).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  await expect(card.locator('a[href^="tel:"]').first()).toBeVisible();
  await expect(card.getByTestId('card-details')).toHaveCount(0);
});
