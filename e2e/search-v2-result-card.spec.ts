import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  hasWashingtonV2Data,
  LOCALE,
  openTextSearch,
  SEATTLE,
  test,
} from './helpers';
import { ASYNC_UI_TIMEOUT_MS, SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** The v2 result card: title, rank box, favorite button and detail button. */

const tenant = getCurrentTenant();

async function openResults(page: Page, width: number) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  await page.setViewportSize({ width, height: 900 });
  await page.goto(url.href);
  await expect(page.getByTestId('resource-link').first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

for (const width of [390, 1280]) {
  test.describe(`at ${width}`, () => {
    test.beforeEach(async ({ page }) => {
      test.skip(!tenant.areaSearch, 'v2 tenants only');
      await openResults(page, width);
    });

    test('the title has no underline at rest and keeps a focus cue', async ({
      page,
    }) => {
      const title = page.getByTestId('resource-link').first();
      await expect(title).toHaveCSS('text-decoration-line', 'none');
      await title.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(title).toHaveCSS('text-decoration-line', 'underline');
    });

    test('the rank is a filled box before the title', async ({ page }) => {
      const rank = page.getByTestId('result-rank').first();
      await expect(rank).toHaveText('1');
      await expect(rank).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    });

    test('the rank box is small and light, not a strong blue block', async ({
      page,
    }) => {
      const rank = page.getByTestId('result-rank').first();
      const box = (await rank.boundingBox())!;
      expect(box.height).toBeLessThanOrEqual(22);
      const background = await rank.evaluate(
        (node) => getComputedStyle(node).backgroundColor,
      );
      const raw = /(?:\/\s*|,\s*)([\d.]+)(%?)\s*\)$/.exec(background);
      const alpha = raw ? Number(raw[1]) / (raw[2] ? 100 : 1) : 1;
      expect(alpha).toBeLessThan(0.5);
    });

    test('the favorite button is at the top, clear of the title', async ({
      page,
    }) => {
      const title = page.getByTestId('resource-link').first();
      const heart = title
        .locator('..')
        .getByRole('button', { name: /^Favorite/ });
      await expect(async () => {
        const titleBox = (await title.boundingBox())!;
        const heartBox = (await heart.boundingBox())!;
        expect(
          heartBox.x - (titleBox.x + titleBox.width),
        ).toBeGreaterThanOrEqual(9.5);
        expect(Math.abs(heartBox.y - titleBox.y)).toBeLessThanOrEqual(8);
      }).toPass({ timeout: ASYNC_UI_TIMEOUT_MS });
    });

    test('Print and Share keep the standard outline button, not the pill', async ({
      page,
    }) => {
      test.skip(width < 1024, 'below desktop Print and Share sit in the menu');
      const tools = page.getByTestId('toolbar-tools');
      const pill = page
        .getByTestId('results-bar')
        .getByTestId('toolbar-filter');
      for (const button of [
        tools.getByRole('button', { name: /^print/i }),
        tools.getByTestId('share-btn'),
      ]) {
        const radius = await button.evaluate((node) =>
          parseFloat(getComputedStyle(node).borderTopLeftRadius),
        );
        const height = (await button.boundingBox())!.height;
        expect(radius).toBeLessThan(height / 2);
      }
      const pillRadius = await pill.evaluate((node) =>
        parseFloat(getComputedStyle(node).borderTopLeftRadius),
      );
      expect(pillRadius).toBeGreaterThanOrEqual(
        (await pill.boundingBox())!.height / 2,
      );
    });

    test('the detail button reads Details Page', async ({ page }) => {
      await expect(
        page.getByRole('link', { name: 'Details Page' }).first(),
      ).toBeVisible();
    });
  });
}

// A person looking for help on a phone or computer wants a card they can scan fast: a clear name, a short text, one row of codes and quiet contact lines.
for (const width of [390, 1280]) {
  test(`at ${width} a logged-out card has a big name, two lines of text, one row of codes and small contact lines`, async ({
    page,
  }) => {
    test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
    await page.setViewportSize({ width, height: 900 });
    await openTextSearch(page, 'food', SEATTLE);
    const texts = page.getByTestId('card-description');
    await expect(texts.first()).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    const measured = () =>
      page.evaluate(() => {
        const all = <T extends Element>(selector: string) => [
          ...document.querySelectorAll<T & HTMLElement>(selector),
        ];
        const lines = all('[data-testid="card-description"]').map((wrap) => {
          const text = wrap.querySelector<HTMLElement>(
            '.parsed-html-content',
          )?.parentElement;
          if (!text) return 0;
          return Math.round(
            text.clientHeight / parseFloat(getComputedStyle(text).lineHeight),
          );
        });
        const codeRows = all('[data-testid="categories-see-more"]').map(
          (more) => (more.previousElementSibling as HTMLElement).clientHeight,
        );
        const title = document.querySelector('[data-testid="resource-link"]')!;
        const phone = document.querySelector<HTMLElement>(
          '#search-container a[href^="tel:"].font-sans',
        )!;
        return {
          mostTextLines: Math.max(...lines),
          tallestCodeRow: Math.max(...codeRows),
          title: parseFloat(getComputedStyle(title).fontSize),
          phoneText: parseFloat(getComputedStyle(phone).fontSize),
          phoneHeight: phone.getBoundingClientRect().height,
        };
      });
    await expect.poll(async () => (await measured()).mostTextLines).toBe(2);
    const card = await measured();
    expect(card.tallestCodeRow, 'one row of codes').toBeLessThanOrEqual(26);
    expect(card.title, 'name size').toBeGreaterThanOrEqual(
      width < 1024 ? 23.5 : 21,
    );
    expect(card.phoneText, 'phone number size').toBeLessThanOrEqual(12.5);
    if (width < 768)
      expect(card.phoneHeight, 'tap area').toBeGreaterThanOrEqual(44);
  });
}

// A person scanning cards on a phone sees each long name set tight, every website inside its card, and whole code names.
for (const width of [320, 390]) {
  test(`at ${width} long names, websites and codes stay whole inside the card`, async ({
    page,
  }) => {
    test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
    await page.setViewportSize({ width, height: 900 });
    await openTextSearch(page, 'food', SEATTLE);
    const title = page.getByTestId('resource-link').first();
    await expect(title).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    const ratio = await title.evaluate(
      (node) =>
        parseFloat(getComputedStyle(node).lineHeight) /
        parseFloat(getComputedStyle(node).fontSize),
    );
    expect(ratio, 'title line height').toBeCloseTo(1.375, 2);

    const website = page
      .locator('[data-search-result] a[aria-label^="Website:"]')
      .first();
    const spill = await website.evaluate((link) => {
      const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
      const text = walker.nextNode()!;
      text.textContent = `https://www.${'averylongwebsitename'.repeat(4)}.org`;
      const card = link.closest('.bg-card')!;
      return (
        link.getBoundingClientRect().right - card.getBoundingClientRect().right
      );
    });
    expect(spill, 'website inside the card').toBeLessThanOrEqual(0);

    const cut = await page.evaluate(
      () =>
        [
          ...document.querySelectorAll('[data-testid="categories-see-more"]'),
        ].flatMap((more) => {
          const row = more.previousElementSibling as HTMLElement;
          const limit = row.getBoundingClientRect().bottom;
          return [...row.children].filter((chip) => {
            const box = chip.getBoundingClientRect();
            return box.top < limit - 1 && box.bottom > limit + 1;
          });
        }).length,
    );
    expect(cut, 'codes cut in half').toBe(0);
  });
}
