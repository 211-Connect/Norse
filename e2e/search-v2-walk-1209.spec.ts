import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * Walk notes 12-09 (v2 results page, left column): an answered question
 * leaves the column, a new query shows the question skeleton, no area-only
 * note, and the question box keeps its full outline while the column scrolls.
 * Skips for tenants without v2.
 */

const tenant = getCurrentTenant();

function pageUrl(path: string, params: Record<string, string> = {}): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/${path}`, base);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.href;
}

async function answerTheQuestion(page: Page) {
  await page.goto(pageUrl('find'), { waitUntil: 'domcontentloaded' });
  const input = page.getByTestId('landing-input');
  test.skip(
    !(await input
      .waitFor({ timeout: UI_SHELL_TIMEOUT_MS })
      .then(() => true)
      .catch(() => false)),
    'tenant has no v2 search',
  );
  const popup = page.getByTestId('landing-guide');
  await expect(async () => {
    await input.fill(tenant.broadQuery);
    await page.getByTestId('landing-submit').click();
    await expect(popup).toBeVisible();
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  const notNow = page.getByTestId('guide-location-not-now');
  const group = popup.getByRole('group');
  await expect(notNow.or(group).first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  if (await notNow.isVisible()) await notNow.click();
  await group.getByRole('button').first().click();
  const proceed = page.getByTestId('guide-continue');
  if (await proceed.isVisible()) await proceed.click();
  await expect(page).toHaveURL(/\/search\?.*needs=/, {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

for (const width of [390, 1280]) {
  test.describe(`v2 walk 12-09 at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });

    test('(a) an answered question is not in the left column', async ({
      page,
    }) => {
      await answerTheQuestion(page);
      await expect(page.getByTestId('resource-link').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.getByTestId('answered-question')).toHaveCount(0);
    });

    test('(b) a new query shows the question skeleton', async ({ page }) => {
      await answerTheQuestion(page);
      await expect(page.getByTestId('resource-link').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await page.route('**/api/v2-search**', async (route) => {
        if (route.request().url().includes('shelter')) {
          await new Promise((done) => setTimeout(done, 4000));
        }
        await route.continue();
      });
      const box = page.getByTestId('search-inline-input');
      await box.fill('shelter');
      await box.press('Enter');
      await expect(page.getByTestId('question-skeleton')).toBeVisible({
        timeout: UI_SHELL_TIMEOUT_MS,
      });
    });

    test('(c) an area-only search shows no area note', async ({ page }) => {
      const area = tenant.areaSearch.county;
      await page.goto(
        pageUrl('search', {
          query: tenant.broadQuery,
          query_type: 'text',
          region: area.regionId,
          location: 'Seattle',
          coords: '-122.3321,47.6062',
        }),
        { waitUntil: 'domcontentloaded' },
      );
      await expect(page.getByTestId('resource-link').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.getByText(/or serving it/)).toHaveCount(0);
    });
  });
}

test.describe('v2 walk 12-09 left column scroll', () => {
  test.use({ viewport: { width: 1280, height: 600 } });

  test('(d) the question box keeps its top outline while the column scrolls', async ({
    page,
  }) => {
    await page.goto(
      pageUrl('search', { query: tenant.broadQuery, query_type: 'text' }),
      {
        waitUntil: 'domcontentloaded',
      },
    );
    const question = page.getByTestId('search-refine-question');
    test.skip(
      !(await question
        .waitFor({ timeout: SEARCH_NAV_TIMEOUT_MS })
        .then(() => true)
        .catch(() => false)),
      'no refine question',
    );
    const scroller = page.getByTestId('filter-scroll');
    await scroller.evaluate((el) => {
      el.scrollTop = 60;
    });
    const outline = await question.evaluate((section) => {
      const scroll = section.closest('[data-testid="filter-scroll"]')!;
      const top = scroll.getBoundingClientRect().top;
      const header = section.querySelector<HTMLElement>('.lg\\:sticky')!;
      const rect = header.getBoundingClientRect();
      const style = getComputedStyle(header);
      return {
        stuckAtTop: Math.abs(rect.top - top) <= 1,
        topBorder: parseFloat(style.borderTopWidth),
      };
    });
    expect(outline.stuckAtTop).toBe(true);
    expect(outline.topBorder).toBeGreaterThan(0);
  });
});

test.describe('v2 walk 12-09 place change keeps answers', () => {
  test.use({ viewport: { width: 1280, height: 844 } });

  const param = (page: Page, key: string) =>
    new URL(page.url()).searchParams.get(key);
  const field = (page: Page) =>
    page.getByTestId('location-field').getByRole('combobox');

  async function pickPlace(page: Page, typed: string, suggestion: string) {
    const open = page.getByRole('button', {
      name: /^(Change location|Add your location)/,
    });
    await expect(async () => {
      if (!(await field(page).isVisible())) await open.click({ timeout: 2000 });
      await field(page).focus({ timeout: 2000 });
    }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
    const clear = page
      .getByTestId('location-field')
      .getByTestId('search-clear-btn');
    if (await clear.isVisible()) await clear.click();
    await field(page).pressSequentially(typed);
    await page.getByRole('option', { name: suggestion, exact: true }).click();
    await expect
      .poll(() => param(page, 'location'), { timeout: SEARCH_NAV_TIMEOUT_MS })
      .toBe(suggestion);
  }

  test('(e) changing the place keeps the answered needs and asks nothing again', async ({
    page,
  }) => {
    const first = tenant.areaSearch.address;
    const second = tenant.areaSearch.unseededCity;
    test.skip(!second, 'needs a second point place');
    await answerTheQuestion(page);
    await expect(page.getByTestId('resource-link').first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    const needs = param(page, 'needs');
    const asked = param(page, 'asked');
    expect(needs).toBeTruthy();
    await pickPlace(page, first.typed, first.suggestion);
    expect(param(page, 'needs')).toBe(needs);
    await pickPlace(page, second!.typed, second!.suggestion);
    await expect(page.getByTestId('resource-link').first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    expect(param(page, 'needs')).toBe(needs);
    expect(param(page, 'asked')).toBe(asked);
    await expect(page.getByTestId('landing-guide')).toHaveCount(0);
  });
});
