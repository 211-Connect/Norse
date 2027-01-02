import type { Locator, Page } from '@playwright/test';

import {
  askForFirstPageFromBrowser,
  expect,
  hasWashingtonV2Data,
  isOnClosedV2Card,
  LOCALE,
  openTextSearch,
  SEATTLE,
  test,
  v2Url,
  waitForSearchResultsSettled,
  getSearchMap,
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

const LONG_DESCRIPTION = Array.from(
  { length: 30 },
  (_, week) => `In week ${week + 1} the pantry gives food for one week.`,
).join(' ');

async function makeEveryCardLong(page: Page) {
  await askForFirstPageFromBrowser(page);
  await page.route(/\/api\/v2-search/, async (route) => {
    const response = await route.fetch();
    const answer = await response.json();
    for (const result of answer.results ?? []) {
      result.service_summary = LONG_DESCRIPTION;
    }
    await route.fulfill({ response, json: answer });
  });
}

const OPEN_CARD_REALIGN_MS = 1500;

async function openAndLetTheListRest(page: Page, card: Locator) {
  await moreInfo(card).click();
  await expect(card.getByTestId('card-details')).toBeVisible();
  await page.waitForTimeout(OPEN_CARD_REALIGN_MS);
}

async function pressAndReadWhereItWas(button: Locator) {
  await button.evaluate((node) =>
    node.addEventListener(
      'pointerdown',
      () => {
        node.dataset.pressedAt = String(node.getBoundingClientRect().top);
      },
      { once: true },
    ),
  );
  await button.click();
  return Number(await button.getAttribute('data-pressed-at'));
}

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
      for (const field of ['phone', 'categories']) {
        if (isOnClosedV2Card(field)) continue;
        await expect(
          card.locator(`[data-component-id="${field}"]:visible`),
        ).toHaveCount(0);
      }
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
      await openAndLetTheListRest(page, first);

      await second
        .getByTestId('resource-link')
        .first()
        .evaluate((title) =>
          title.scrollIntoView({ block: 'center', behavior: 'instant' }),
        );
      const pressedAt = await pressAndReadWhereItWas(moreInfo(second));
      await expect(second.getByTestId('card-details')).toBeVisible();
      await expect(first.getByTestId('card-details')).toHaveCount(0);
      expect(
        Math.abs((await topOf(moreInfo(second))) - pressedAt),
      ).toBeLessThan(2);
      await expect(moreInfo(second)).toContainText('Less info');

      const details = second.getByTestId('card-details');
      expect(await topOf(details)).toBeGreaterThan(pressedAt);
      const withPhone = isOnClosedV2Card('phone') ? second : details;
      await expect(withPhone.locator('a[href^="tel:"]')).toBeVisible();
      const withCategories = isOnClosedV2Card('categories') ? second : details;
      await expect(withCategories).toContainText("What's Here");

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
      await makeEveryCardLong(page);
      await openSearch(page, width, locale);
      await expect(
        page.locator(
          '[data-testid="card-description-toggle"], [data-testid="card-eligibility-toggle"]',
        ),
      ).toHaveCount(0);
      const card = cardAt(page, 0);
      await expect(card).toContainText(LONG_DESCRIPTION);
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

const BARS_SETTLE_MS = 800;

const bringTitleToTheTop = async (page: Page, card: Locator) =>
  expect(async () => {
    await scrollUntilTitleIsAtTheTop(card);
    await page.waitForTimeout(BARS_SETTLE_MS);
    expect(await coveredPartOfTitle(card)).toBe(0);
  }, 'the title stands free under the bars').toPass({
    timeout: SEARCH_NAV_TIMEOUT_MS,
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
      await makeEveryCardLong(page);
      await openSearch(page, width, locale);
      const card = cardAt(page, 0);
      await expect(card).toContainText(LONG_DESCRIPTION);
      await moreInfo(card).scrollIntoViewIfNeeded();
      await bringTitleToTheTop(page, card);
      await moreInfo(card).click();
      await expect(moreInfo(card)).toHaveAttribute('aria-expanded', 'true');
      await page.waitForTimeout(1500);
      expect(
        await coveredPartOfTitle(card),
        'the title is in sight after More info',
      ).toBe(0);

      await moreInfo(card).click();
      await bringTitleToTheTop(page, card);
      await scrollUntilHalfTheTitleIsCovered(card);
      await page.waitForTimeout(800);
      await moreInfo(card).click();
      await page.waitForTimeout(1500);
      expect(await coveredPartOfTitle(card)).toBe(0);
    });
  }
}

// A person who opens a long text with the title at the top of the list still
// reads which service it is: the title wins, and the button moves down.
for (const width of WIDTHS) {
  test(`at ${width} More info on a title at the top moves the button, not the title out of view`, async ({
    page,
  }) => {
    await makeEveryCardLong(page);
    await openSearch(page, width);
    await openAndLetTheListRest(page, cardAt(page, 0));
    const card = cardAt(page, 1);
    await moreInfo(card).scrollIntoViewIfNeeded();
    await bringTitleToTheTop(page, card);
    const pressedAt = await pressAndReadWhereItWas(moreInfo(card));
    await expect(moreInfo(card)).toHaveAttribute('aria-expanded', 'true');
    await page.waitForTimeout(OPEN_CARD_REALIGN_MS);
    expect(await coveredPartOfTitle(card)).toBe(0);
    expect((await topOf(moreInfo(card))) - pressedAt).toBeGreaterThan(2);
  });
}

const LONG_CONTACT =
  '15623 Des Moines Memorial Drive South, Sunnydale Elementary School, Burien, WA 98148 · 12.3 miles';

const contactsPastTheEdge = (card: Locator) =>
  card.evaluate((node, long) => {
    const links = [
      ...node.querySelectorAll<HTMLElement>(
        ['address', 'phone', 'website', 'email']
          .map((field) => `[data-component-id="${field}"] :is(a, button)`)
          .join(','),
      ),
    ].filter((link) => link.getClientRects().length > 0);
    for (const link of links) {
      (link.querySelector('span') ?? link).textContent = long;
    }
    return {
      measured: links.length > 0,
      past: links.filter((link) => {
        const row = link.closest('[data-component-id]')!;
        const edge = Math.min(
          row.getBoundingClientRect().right,
          link.closest('[data-testid="result-card"]')!.getBoundingClientRect()
            .right,
        );
        return link.getBoundingClientRect().right > edge + 1;
      }).length,
    };
  }, LONG_CONTACT);

const NOTHING_PAST = { measured: true, past: 0 };

for (const width of [360, 390, 834, 1112, 1440]) {
  // A person must read the whole address, on the card and on paper.
  test(`at ${width} no contact row passes the text edge of its card`, async ({
    page,
  }) => {
    await openSearch(page, width);
    const card = cardAt(page, 0);
    expect(await contactsPastTheEdge(card), 'closed card').toEqual(
      NOTHING_PAST,
    );
    if ((await moreInfo(card).count()) > 0) {
      await moreInfo(card).click();
      await expect(moreInfo(card)).toHaveAttribute('aria-expanded', 'true');
      expect(await contactsPastTheEdge(card), 'More info').toEqual(
        NOTHING_PAST,
      );
    }
    await page.emulateMedia({ media: 'print' });
    expect(await contactsPastTheEdge(card), 'print').toEqual(NOTHING_PAST);
  });
}

test('at 834 no contact row of a tapped pin passes the card edge', async ({
  page,
}) => {
  await openSearch(page, 834);
  await page
    .getByTestId('results-view-toggle')
    .getByRole('button', { name: /map/i })
    .click();
  await getSearchMap(page)
    .locator('.custom-marker')
    .first()
    .dispatchEvent('click');
  const card = page.getByTestId('pin-card').getByTestId('result-card');
  await expect(card).toBeVisible();
  expect(await contactsPastTheEdge(card)).toEqual(NOTHING_PAST);
});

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

// A person who scans crisis results wants every card to read the same way, with
// the red label on it and the number one press away.
test('a crisis result card shows its phone where the card layout puts it', async ({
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
  const phoneLinks = card.locator('a[href^="tel:"]:visible');
  if (!isOnClosedV2Card('phone')) {
    await expect(phoneLinks).toHaveCount(0);
    await moreInfo(card).click();
  }
  await expect(phoneLinks.first()).toBeVisible();
});
