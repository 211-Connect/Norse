import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * Walk notes 12-09 (phone list view): the site header leaves the screen when
 * the question is pinned and returns on scroll up, never under the question;
 * the question's back control sits beside the title, also for a second
 * question in a row. Skips for tenants without v2.
 */

const tenant = getCurrentTenant();

function searchUrl(): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('query_type', 'hybrid');
  return url.href;
}

async function keepAskingTheQuestion(page: Page) {
  await page.route('**/api/v2-search**', async (route) => {
    const url = new URL(route.request().url());
    for (const name of ['asked', 'needs', 'not_needed', 'unanswered', 'passed_needs']) {
      url.searchParams.delete(name);
    }
    await route.fulfill({ response: await route.fetch({ url: url.href }) });
  });
}

async function openQuestion(page: Page) {
  await keepAskingTheQuestion(page);
  await page.goto(searchUrl(), { waitUntil: 'domcontentloaded' });
  const question = page.getByTestId('search-refine-question');
  await question.waitFor({ timeout: SEARCH_NAV_TIMEOUT_MS });
  test.skip(
    (await question.getAttribute('data-question')) === 'done',
    'query gives no clarifying question',
  );
  return question;
}

async function box(page: Page, testId: string) {
  return page.getByTestId(testId).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  });
}

for (const width of [390, 1280]) {
  test.describe(`v2 question back control at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });

    test('(b) back sits beside the title for a second question', async ({
      page,
    }) => {
      const question = await openQuestion(page);
      const first = question.getByRole('group').getByRole('button').first();
      const proceed = page.getByTestId('refine-continue');
      const back = page.getByTestId('refine-back');
      await expect(async () => {
        if ((await first.getAttribute('aria-pressed')) !== 'true') {
          await first.click();
        }
        await expect(proceed.or(back).first()).toBeVisible({ timeout: 2000 });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      if (await proceed.isVisible()) await proceed.click();
      await expect(back).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.getByTestId('refine-toggle')).toBeVisible();
      const backBox = await box(page, 'refine-back');
      const title = await box(page, 'refine-toggle');
      expect(backBox.right).toBeLessThanOrEqual(title.left + 4);
      expect(backBox.top).toBeLessThan(title.bottom);
      expect(backBox.bottom).toBeGreaterThan(title.top);
    });
  });
}

test.describe('v2 sticky question at 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('(a) the header leaves when the question pins and returns on scroll up', async ({
    page,
  }) => {
    await openQuestion(page);
    await expect(page.getByTestId('resource-link').first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    const readBoxes = () =>
      page.evaluate(() => {
        const rect = (el: Element | null) => {
          const r = el?.getBoundingClientRect();
          return r ? { top: r.top, bottom: r.bottom } : null;
        };
        const header = rect(document.querySelector('header'));
        const section = document.querySelector(
          '[data-testid="search-refine-question"]',
        );
        const pinned =
          section?.parentElement &&
          getComputedStyle(section.parentElement).position === 'fixed';
        return { header, question: rect(section ?? null), pinned };
      });

    let seenPinned = false;
    for (let step = 0; step < 12; step++) {
      await page.mouse.wheel(0, 250);
      await page.waitForTimeout(500);
      const { header, question, pinned } = await readBoxes();
      if (!pinned || !header || !question) continue;
      seenPinned = true;
      expect(header.bottom).toBeLessThanOrEqual(0);
    }
    expect(seenPinned).toBe(true);

    await page.mouse.wheel(0, -200);
    await page.waitForTimeout(700);
    const up = await readBoxes();
    expect(up.header?.bottom ?? 0).toBeGreaterThan(0);
    if (up.pinned) {
      expect(up.question?.top ?? 0).toBeGreaterThanOrEqual(
        (up.header?.bottom ?? 0) - 1,
      );
    }
  });
});
