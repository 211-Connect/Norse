import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  answerShownQuestion,
  expect,
  isV2SearchEnabled,
  LOCALE,
  test,
  visibleQuestion,
  waitForSearchResultsSettled,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * Back button on the question box and the answers box with Clear answers.
 * Skips on sites that run v1 search.
 */

test.skip(!isV2SearchEnabled(), 'This site runs v1 search');

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };
const MAX_QUESTIONS = 8;
const QUIET_QUESTION_QUERY = 'dentist';

const question = visibleQuestion;
const answersBox = (page: Page) =>
  page.getByTestId('answers-box').filter({ visible: true });

async function open(page: Page, query = 'food and rent') {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', query);
  url.searchParams.set('coords', '-122.33,47.60');
  url.searchParams.set('distance', '10');
  await page.goto(url.href);
}

async function unfold(box: Locator) {
  const toggle = box.getByTestId('refine-toggle');
  if ((await toggle.getAttribute('aria-expanded')) === 'false') {
    await toggle.click();
  }
}

async function answerNext(page: Page) {
  await answerShownQuestion(page);
  await expect(question(page).or(answersBox(page)).first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

async function answerAll(page: Page) {
  for (let i = 0; i < MAX_QUESTIONS; i++) {
    if (await answersBox(page).count()) return;
    await answerNext(page);
  }
}

for (const viewport of [DESKTOP, PHONE]) {
  test.describe(`v2 back and Clear answers at ${viewport.width}px`, () => {
    test.use({ viewport });
    test.setTimeout(120_000);

    test('back, then the answers box, then Clear answers', async ({ page }) => {
      await open(page);
      const first = question(page);
      await expect(first).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const firstId = await first.getAttribute('data-question');
      await expect(first.getByTestId('question-back')).toHaveCount(0);
      await expect(page.getByTestId('clear-answers')).toHaveCount(0);

      await answerNext(page);
      await expect(question(page)).toHaveCount(1);
      await question(page).getByTestId('question-back').click();
      await expect(question(page)).toHaveAttribute('data-question', firstId!, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(
        question(page).locator('button[aria-pressed="true"]'),
      ).toHaveCount(0);
      await expect(question(page).getByTestId('question-back')).toHaveCount(0);

      await answerAll(page);
      const box = answersBox(page);
      await expect(box.locator('li')).toHaveCount(0);
      const frame = (await box.boundingBox())!;
      const arrow = (await box.getByTestId('question-back').boundingBox())!;
      expect(arrow.width).toBeLessThanOrEqual(24);
      expect(arrow.x - frame.x).toBeLessThanOrEqual(2);
      await expect(box.getByTestId('question-back')).toBeEnabled();
      await box.getByTestId('clear-answers').click();
      await expect(question(page)).toHaveAttribute('data-question', firstId!, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      const params = new URL(page.url()).searchParams;
      expect(params.get('needs')).toBeNull();
      expect(params.get('urgency')).toBeNull();
      expect(params.get('query')).toBe('food and rent');
      expect(params.get('coords')).toBe('-122.33,47.60');
      expect(params.get('distance')).toBe('10');
    });
  });
}

for (const viewport of [DESKTOP, PHONE]) {
  test.describe(`v2 back button place at ${viewport.width}px`, () => {
    test.use({ viewport });
    test.setTimeout(120_000);

    test('the back button is small and keeps its 9 px gap to the card edge', async ({
      page,
    }) => {
      await open(page);
      await expect(question(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await answerNext(page);
      const card = (await question(page).boundingBox())!;
      const small = (await question(page)
        .getByTestId('question-back')
        .boundingBox())!;
      expect(small.width).toBeLessThanOrEqual(24);
      const gap = small.x - card.x;
      expect(
        gap,
        'Lucas 12-18: the Back button keeps its 9 px gap',
      ).toBeGreaterThanOrEqual(8);
      expect(gap).toBeLessThanOrEqual(10);
    });
  });
}

for (const viewport of [DESKTOP, PHONE]) {
  test.describe(`v2 Clear answers after Not in a crisis at ${viewport.width}px`, () => {
    test.use({ viewport });
    test.setTimeout(150_000);

    test('2.19 the crisis card comes back', async ({ page }) => {
      await open(page, 'i need food and i want to die');
      const card = page.getByTestId('crisis-card');
      await expect(card).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await page.getByTestId('crisis-not-crisis').click();
      await expect(card).toHaveCount(0, { timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(question(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await answerAll(page);
      await answersBox(page).getByTestId('clear-answers').click();
      await expect(card).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    });
  });
}

for (const viewport of [DESKTOP, PHONE]) {
  test.describe(`v2 Back after Other at ${viewport.width}px`, () => {
    test.use({ viewport });
    test.setTimeout(120_000);

    test('shows no tick that was set before the Other text', async ({
      page,
    }) => {
      await open(page);
      const first = question(page);
      await expect(first).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const firstId = await first.getAttribute('data-question');
      await unfold(first);
      await first.locator('[role=group] button').first().click();
      await expect(
        first.locator('[role=group] button[aria-pressed="true"]'),
      ).toHaveCount(1);
      await first.getByTestId('show-more-options').click();
      await first.getByTestId('other-box').fill('transport to appointments');
      await first.getByRole('button', { name: 'Send your answer' }).click();
      await expect(
        page.locator(`[data-question="${firstId}"]`).filter({ visible: true }),
      ).toHaveCount(0, { timeout: SEARCH_NAV_TIMEOUT_MS });
      await page.goBack();
      await expect(question(page)).toHaveAttribute('data-question', firstId!, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await unfold(question(page));
      await expect(
        question(page).locator('[role=group] button').first(),
      ).toBeVisible();
      await expect(
        question(page).locator('[role=group] button[aria-pressed="true"]'),
      ).toHaveCount(0);
    });
  });
}

test.describe('v2 quiet question at 390px', () => {
  test.use({ viewport: PHONE });

  test('is folded from the first paint, so the cards do not jump', async ({
    page,
  }) => {
    await open(page, QUIET_QUESTION_QUERY);
    const card = page.locator('[data-search-result] [id]').first();
    await expect(card).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await page.addInitScript(() => {
      const tops = new Set<number>();
      Object.assign(window, { cardTops: tops });
      const read = () => {
        const first = document.querySelector('[data-search-result] [id]');
        if (first && document.styleSheets.length > 0) {
          tops.add(Math.round(first.getBoundingClientRect().top + scrollY));
        }
        requestAnimationFrame(read);
      };
      requestAnimationFrame(read);
    });
    await page.reload();
    await waitForSearchResultsSettled(page);
    const tops = await page.evaluate(() => [
      ...(window as unknown as { cardTops: Set<number> }).cardTops,
    ]);
    expect(
      tops.length,
      'card positions recorded from the first paint',
    ).toBeGreaterThan(0);
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(20);
    await expect(
      visibleQuestion(page).getByTestId('refine-toggle'),
      'the quiet question starts folded',
    ).toHaveAttribute('aria-expanded', 'false');
  });
});
