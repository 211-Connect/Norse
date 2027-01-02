import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * Back button on the question box and the answers box with Clear answers.
 * Skips for tenants without v2.
 */

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };
const MAX_QUESTIONS = 8;

const question = (page: Page) =>
  page.getByTestId('search-refine-question').filter({ visible: true });
const answersBox = (page: Page) =>
  page.getByTestId('answers-box').filter({ visible: true });

async function open(page: Page) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', 'food and rent');
  url.searchParams.set('coords', '-122.33,47.60');
  url.searchParams.set('distance', '10');
  await page.goto(url.href, { waitUntil: 'networkidle' });
  test.skip(
    !(await page.getByTestId('search-inline-input').isVisible()),
    'tenant has no v2 search',
  );
}

async function unfold(box: Locator) {
  const toggle = box.getByTestId('refine-toggle');
  if ((await toggle.getAttribute('aria-expanded')) === 'false') {
    await toggle.click();
  }
}

async function answerNext(page: Page, pickFirst: boolean) {
  const box = question(page);
  await unfold(box);
  const id = await box.getAttribute('data-question');
  const firstOption = box.locator('[role=group] button').first();
  if (pickFirst) await firstOption.click();
  const submit = box.getByTestId('refine-continue');
  if (id === 'urgency_ask') {
    if (!pickFirst) await firstOption.click();
  } else if (pickFirst) {
    if (await submit.isVisible()) await submit.click();
  } else {
    await expect(
      submit.or(box.getByTestId('refine-none')),
      `question ${id} can be passed without picking an answer`,
    ).toBeVisible();
    await submit.or(box.getByTestId('refine-none')).click();
  }
  await expect(
    page.locator(`[data-question="${id}"]`).filter({ visible: true }),
  ).toHaveCount(0, { timeout: SEARCH_NAV_TIMEOUT_MS });
  await expect(question(page).or(answersBox(page)).first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

async function answerAll(page: Page) {
  for (let i = 0; i < MAX_QUESTIONS; i++) {
    if (await answersBox(page).count()) return;
    await answerNext(page, false);
  }
}

for (const viewport of [DESKTOP, PHONE]) {
  test.describe(`v2 back and Clear answers at ${viewport.width}px`, () => {
    test.use({ viewport });
    test.setTimeout(120_000);

    // A person answers or passes each question, can step back, and can clear every answer to start over.
    test('back, then the answers box, then Clear answers', async ({ page }) => {
      await open(page);
      const first = question(page);
      await expect(first).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const firstId = await first.getAttribute('data-question');
      await expect(first.getByTestId('question-back')).toHaveCount(0);
      await expect(page.getByTestId('clear-answers')).toHaveCount(0);

      await answerNext(page, true);
      const second = question(page);
      await expect(second).not.toHaveAttribute('data-question', firstId!, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(second.getByTestId('question-back')).toBeEnabled();
      const card = (await second.boundingBox())!;
      const small = (await second.getByTestId('question-back').boundingBox())!;
      expect(small.width).toBeLessThanOrEqual(24);
      expect(small.x - card.x).toBeLessThanOrEqual(10);
      await second.getByTestId('question-back').click();
      await expect(question(page)).toHaveAttribute('data-question', firstId!, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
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
      await expect(question(page).getByTestId('question-back')).toHaveCount(0);
      expect(new URL(page.url()).searchParams.get('needs')).toBeNull();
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
      await expect(page).toHaveURL(/transport/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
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

for (const viewport of [DESKTOP, PHONE]) {
  test.describe(`v2 question title at ${viewport.width}px`, () => {
    test.use({ viewport });
    test.setTimeout(120_000);

    // A person can close and reopen a question by its title, and the answers are there when it is open.
    test('a tap on the title flips the question and a second tap flips it back', async ({
      page,
    }) => {
      await open(page);
      const box = question(page);
      await expect(box).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const toggle = box.getByTestId('refine-toggle');
      test.skip(await toggle.isDisabled(), 'this question cannot be closed');
      const answer = box.locator('[role=group] button').first();
      const start = (await toggle.getAttribute('aria-expanded'))!;
      const other = start === 'true' ? 'false' : 'true';

      for (const expanded of [other, start]) {
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-expanded', expanded);
        if (expanded === 'true') await expect(answer).toBeVisible();
      }
    });
  });
}

test.describe('v2 quiet question at 390px', () => {
  test.use({ viewport: PHONE });

  test('is folded from the first paint, so the cards do not jump', async ({
    page,
  }) => {
    await open(page);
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
    await page.reload({ waitUntil: 'networkidle' });
    const tops = await page.evaluate(() => [
      ...(window as unknown as { cardTops: Set<number> }).cardTops,
    ]);
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(20);
  });
});
