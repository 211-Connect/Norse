import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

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

    test('the title is 5 to 10 percent bigger than before', async ({
      page,
    }) => {
      const title = page.getByTestId('resource-link').first();
      const size = await title.evaluate((node) =>
        parseFloat(getComputedStyle(node).fontSize),
      );
      const before = width >= 1024 ? 18 : 20.64;
      expect(size).toBeGreaterThanOrEqual(before * 1.05);
      expect(size).toBeLessThanOrEqual(before * 1.1);
    });

    test('the favorite button is at the top, clear of the title', async ({
      page,
    }) => {
      const title = page.getByTestId('resource-link').first();
      const heart = title
        .locator('..')
        .getByRole('button', { name: /^Favorite/ });
      const titleBox = (await title.boundingBox())!;
      const heartBox = (await heart.boundingBox())!;
      expect(heartBox.x - (titleBox.x + titleBox.width)).toBeGreaterThanOrEqual(
        9.5,
      );
      expect(Math.abs(heartBox.y - titleBox.y)).toBeLessThanOrEqual(8);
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

test.describe('the show-more line above the card buttons', () => {
  function cardWithToggle(page: Page) {
    return page.locator('[data-card-toggle]').first();
  }

  async function rowHeights(page: Page) {
    const toggle = cardWithToggle(page);
    await expect(toggle).toHaveCount(1);
    return toggle.evaluate((node) => {
      const wrapper = node.parentElement!;
      const buttons = wrapper.querySelector(':scope > div')!;
      return {
        wrapper: wrapper.getBoundingClientRect().height,
        buttons: buttons.getBoundingClientRect().height,
      };
    });
  }

  test('on a computer it takes no space until the pointer is on the card', async ({
    page,
  }) => {
    test.skip(!tenant.areaSearch, 'v2 tenants only');
    await openResults(page, 1280);
    await page.mouse.move(2, 2);
    const rest = await rowHeights(page);
    expect(rest.wrapper - rest.buttons).toBeLessThanOrEqual(1);
    const toggle = cardWithToggle(page);
    await toggle.scrollIntoViewIfNeeded();
    const card = toggle.locator('xpath=ancestor::*[@id][1]');
    const before = (await card.boundingBox())!.height;
    await card.hover();
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveCSS('opacity', '1');
    expect((await card.boundingBox())!.height).toBe(before);
  });

  test.describe('on a phone', () => {
    test.use({ hasTouch: true, isMobile: true });

    test('it is always there above the buttons', async ({ page }) => {
      test.skip(!tenant.areaSearch, 'v2 tenants only');
      await openResults(page, 390);
      const toggle = cardWithToggle(page);
      await toggle.scrollIntoViewIfNeeded();
      await expect(toggle).toHaveCSS('opacity', '1');
      const rest = await rowHeights(page);
      expect(rest.wrapper - rest.buttons).toBeGreaterThanOrEqual(24);
    });
  });
});
