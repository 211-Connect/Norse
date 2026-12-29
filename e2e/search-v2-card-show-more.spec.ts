import type { Locator, Page } from '@playwright/test';

import {
  expect,
  hasWashingtonV2Data,
  openTextSearch,
  SEATTLE,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * A v2 result card is short: description, eligibility and hours, then More info,
 * Details Page and Share. Everything else opens below that row.
 */

const WIDTHS = [390, 834, 1024, 1280];

async function openSearch(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await openTextSearch(page, 'food', SEATTLE);
  await waitForSearchResultsSettled(page);
  await expect(page.getByTestId('card-description').first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

const cardAt = (page: Page, index: number) =>
  page
    .getByTestId('card-description')
    .nth(index)
    .locator('xpath=ancestor::*[@data-search-result][1]');

const moreInfo = (card: Locator) => card.locator('[data-card-toggle]');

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

      await moreInfo(second).evaluate((button) =>
        button.scrollIntoView({ block: 'center', behavior: 'instant' }),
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

// A person who reads a text that is cut off wants the rest of that text, and
// does not want the whole card to open.
for (const width of [390, 1280]) {
  test(`at ${width} Show more opens only the cut text`, async ({ page }) => {
    await openSearch(page, width);
    const cutTexts =
      width < 768
        ? ['card-description', 'card-eligibility']
        : ['card-eligibility'];
    for (const testId of cutTexts) {
      const toggle = page.getByTestId(`${testId}-toggle`).first();
      await expect(toggle).toContainText('Show more');
      const card = toggle.locator('xpath=ancestor::*[@data-search-result][1]');
      const text = card.getByTestId(testId).locator('.card-clamp');
      const height = () => text.evaluate((node) => node.clientHeight);
      const cut = await height();
      await toggle.click();
      await expect.poll(height).toBeGreaterThan(cut);
      await expect(toggle).toContainText('Show less');
      await expect(card.getByTestId('card-details')).toHaveCount(0);
      await toggle.click();
      await expect.poll(height).toBe(cut);
      await text.click();
      await expect.poll(height).toBeGreaterThan(cut);
      await expect(card.getByTestId('card-details')).toHaveCount(0);
    }
  });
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
