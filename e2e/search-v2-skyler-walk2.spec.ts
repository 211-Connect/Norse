import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

const tenant = getCurrentTenant();
const STUCK_QUESTION_MAX_PX = 100;

function searchUrl(query: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', query);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  return url.href;
}

const top = (page: Page, testId: string) =>
  page
    .getByTestId(testId)
    .filter({ visible: true })
    .first()
    .evaluate((el) => el.getBoundingClientRect().top);

const bottom = (page: Page, testId: string) =>
  page
    .getByTestId(testId)
    .filter({ visible: true })
    .first()
    .evaluate((el) => el.getBoundingClientRect().bottom);

async function scrollResults(page: Page, y: number) {
  await page.evaluate((to) => {
    window.scrollTo(0, to);
    const container = document.getElementById('search-container');
    if (container && container.scrollHeight > container.clientHeight)
      container.scrollTop = to;
  }, y);
  await page.waitForTimeout(400);
}

test.describe('Skyler walk 2 at 1280px', () => {
  test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
  test.use({ viewport: { width: 1280, height: 800 } });

  test('results bar order: Matches, Sort, Filter', async ({ page }) => {
    await page.goto(searchUrl('food and rent'), { waitUntil: 'networkidle' });
    const bar = page.getByTestId('results-bar');
    await expect(bar).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    const sort = bar.getByRole('combobox', { name: /sort by/i });
    const matches = bar.getByTestId('matches-select');
    const filter = bar.getByTestId('toolbar-filter');
    await page.waitForLoadState('networkidle');
    test.skip(
      (await matches.count()) === 0,
      'The search API returned no need tabs, so there is no Matches control',
    );
    await expect(matches).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    const x = async (locator: typeof sort) => (await locator.boundingBox())!.x;
    const [sortX, matchesX, filterX] = [
      await x(sort),
      await x(matches),
      await x(filter),
    ];
    expect(matchesX).toBeLessThan(sortX);
    expect(sortX).toBeLessThan(filterX);
  });

  test('a question scrolled past pins as a slim bar under the results bar, with Expand', async ({
    page,
  }) => {
    await page.goto(searchUrl('food and rent'), { waitUntil: 'networkidle' });
    const question = page
      .getByTestId('search-refine-question')
      .filter({ visible: true });
    await expect(question).toHaveCount(1, { timeout: SEARCH_NAV_TIMEOUT_MS });
    const expand = question.getByTestId('refine-expand');
    await expect(expand).toHaveCount(0);
    await scrollResults(page, 900);
    await expect(expand).toBeVisible();
    const top = () => question.evaluate((el) => el.getBoundingClientRect().top);
    expect(await top()).toBeGreaterThanOrEqual(
      (await bottom(page, 'results-bar')) - 1,
    );
    const slim = (await question.boundingBox())!.height;
    await expand.click();
    await expect(question.getByTestId('option-card').first()).toBeVisible();
    expect((await question.boundingBox())!.height).toBeGreaterThan(slim);
    await scrollResults(page, 0);
    await expect(expand).toHaveCount(0);
  });

  test('the crisis and emergency line row has no white background when the search box is focused', async ({
    page,
  }) => {
    await page.goto(searchUrl('I want to kill myself'), {
      waitUntil: 'networkidle',
    });
    await page.getByTestId('search-inline-input').click();
    await page.waitForTimeout(500);
    const whiteAncestors = await page
      .getByText(/Crisis line/)
      .first()
      .evaluate((chip) => {
        const white: string[] = [];
        for (
          let el = chip.parentElement;
          el && el.tagName !== 'FORM';
          el = el.parentElement
        ) {
          const color = getComputedStyle(el).backgroundColor;
          if (color === 'rgb(255, 255, 255)') white.push(el.className);
        }
        return white;
      });
    expect(whiteAncestors).toEqual([]);
  });
});

test.describe('Skyler walk 2 at 390px', () => {
  test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
  test.use({ viewport: { width: 390, height: 844 } });

  test('scrolled: header is half height, search bar under it, question under the bar, no overlap', async ({
    page,
  }) => {
    await page.goto(searchUrl('food and rent'), { waitUntil: 'networkidle' });
    await expect(
      page.getByTestId('search-refine-question').filter({ visible: true }),
    ).toHaveCount(1, { timeout: SEARCH_NAV_TIMEOUT_MS });
    for (const y of [300, 700, 1200, 700]) {
      await scrollResults(page, y);
      const headerBottom = await page
        .locator('header')
        .first()
        .evaluate((el) => el.getBoundingClientRect().bottom);
      expect(headerBottom).toBeLessThanOrEqual(40);
      const barTop = await top(page, 'search-sticky-bar');
      expect(barTop).toBeGreaterThanOrEqual(headerBottom - 1);
      const barBottom = await bottom(page, 'search-sticky-bar');
      const question = page
        .getByTestId('search-refine-question')
        .filter({ visible: true });
      const questionTop = await question.evaluate(
        (el) => el.getBoundingClientRect().top,
      );
      const questionBottom = await question.evaluate(
        (el) => el.getBoundingClientRect().bottom,
      );
      const collapsed = questionBottom - questionTop < STUCK_QUESTION_MAX_PX;
      if (collapsed) expect(questionTop).toBeGreaterThanOrEqual(barBottom - 1);
    }
  });

  test('results bar order: Matches, then one Sort and filter button', async ({
    page,
  }) => {
    await page.goto(searchUrl('food and rent'), { waitUntil: 'networkidle' });
    const bar = page.getByTestId('results-bar');
    await expect(bar).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    const matches = bar.getByTestId('matches-select');
    const filter = bar.getByTestId('toolbar-filter');
    await page.waitForLoadState('networkidle');
    test.skip(
      (await matches.count()) === 0,
      'The search API returned no need tabs, so there is no Matches control',
    );
    await expect(matches).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(filter).toHaveText(/sort and filter/i);
    await expect(bar.getByRole('combobox', { name: /sort by/i })).toHaveCount(
      0,
    );
    const x = async (locator: typeof matches) =>
      (await locator.boundingBox())!.x;
    expect(await x(matches)).toBeLessThan(await x(filter));
  });
});
