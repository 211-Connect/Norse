import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { expect, LOCALE, openFilterGroups, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * UI sweep 12-09: the browser Back button after a filter click brings back
 * the unfiltered page: no box stays ticked and the cards and count match the
 * page before the click. Skips for tenants without v2.
 */

const PLACE = 'location=Seattle&coords=-122.3321,47.6062';

function searchUrl(params: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  return new URL(`${LOCALE}/search?${params}`, base).href;
}

const cardIds = (page: Page) =>
  page
    .locator('[data-search-result] [id]')
    .evaluateAll((nodes) => nodes.map((node) => node.id).join('|'));

const resultCount = (page: Page) =>
  page
    .locator('main')
    .innerText()
    .then((text) => text.match(/\d+\s*[-–]\s*\d+ of \d+|\d+ results?/)?.[0]);

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`back after a filter click at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('Back unticks the filter and restores the unfiltered results', async ({
      page,
    }) => {
      await page.route(/^(tel|sms):/, (route) => route.abort());
      await page.goto(searchUrl(`query=food+pantry&${PLACE}`));
      test.skip(
        !(await page
          .getByTestId('search-inline-input')
          .waitFor({ timeout: SEARCH_NAV_TIMEOUT_MS })
          .then(() => true)
          .catch(() => false)),
        'tenant has no v2 search',
      );
      await expect(async () => {
        expect((await cardIds(page)).length).toBeGreaterThan(0);
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await page.waitForLoadState('networkidle').catch(() => undefined);
      const before = await cardIds(page);
      const countBefore = await resultCount(page);
      const unfilteredUrl = page.url();

      const openFilters = page.getByRole('button', { name: /^filter$/i });
      const options = page.locator('button[role=checkbox]:visible');
      await expect(async () => {
        if (await openFilters.isVisible()) await openFilters.click();
        await openFilterGroups(page);
        await expect(options.nth(0)).toBeVisible({ timeout: 3000 });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await options.nth(0).click();
      await expect(page).not.toHaveURL(unfilteredUrl);
      await expect(async () => {
        expect(await cardIds(page)).not.toBe(before);
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS * 2 });

      await page.goBack();
      await expect(page).toHaveURL(unfilteredUrl);
      await expect(async () => {
        expect(await resultCount(page)).toBe(countBefore);
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS * 2 });
      if (await openFilters.isVisible()) await openFilters.click();
      await openFilterGroups(page);
      await expect(
        page.locator('button[role=checkbox][aria-checked=true]'),
      ).toHaveCount(0);
    });
  });
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`result count while an answer loads at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('the count never reads 0-0 of 0 while the next results load', async ({
      page,
    }) => {
      await page.route(/^(tel|sms):/, (route) => route.abort());
      await page.goto(
        searchUrl(
          'query=free+clinic&location=Wenatchee&coords=-120.3103,47.4235',
        ),
      );
      test.skip(
        !(await page
          .getByTestId('search-inline-input')
          .waitFor({ timeout: SEARCH_NAV_TIMEOUT_MS })
          .then(() => true)
          .catch(() => false)),
        'tenant has no v2 search',
      );
      await expect(async () => {
        expect((await cardIds(page)).length).toBeGreaterThan(0);
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await page.waitForLoadState('networkidle').catch(() => undefined);

      await page.route('**/api/v2-search**', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 4000));
        await route.continue().catch(() => undefined);
      });
      const question = page.getByTestId('search-refine-question').first();
      const toggle = question.getByTestId('refine-toggle');
      const option = question
        .locator(
          '[data-testid="option-card"] button:not([data-testid="option-info"])',
        )
        .first();
      if (!(await option.isVisible()) && (await toggle.isVisible())) {
        await toggle.click();
      }
      const next = question.getByTestId('refine-continue');
      if (!(await next.isVisible().catch(() => false))) await option.click();
      if (await next.isVisible().catch(() => false)) await next.click();

      const shown = new Set<string>();
      for (let i = 0; i < 16; i += 1) {
        for (const text of await page
          .locator('#result-total')
          .allInnerTexts()) {
          shown.add(text.trim());
        }
        await page.waitForTimeout(250);
      }
      expect(
        [...shown].filter((text) => /^0\s*-\s*0 of 0$/.test(text)),
      ).toEqual([]);
      await expect(async () => {
        expect(await resultCount(page)).toMatch(/[1-9]/);
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS * 2 });
    });
  });
}
