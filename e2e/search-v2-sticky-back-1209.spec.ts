import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  expectV2SearchShown,
  isV2SearchEnabled,
  LOCALE,
  test,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * Walk notes 12-09 (phone list view): the site header leaves the screen when
 * the question is pinned and returns on scroll up, never under the question.
 * The back control left in 12-10 B7. Skips for tenants without v2.
 */

const tenant = getCurrentTenant();

function searchUrl(): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('query_type', 'hybrid');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  return url.href;
}

async function keepAskingTheQuestion(page: Page) {
  await page.route('**/api/v2-search**', async (route) => {
    const url = new URL(route.request().url());
    for (const name of [
      'asked',
      'needs',
      'not_needed',
      'unanswered',
      'passed_needs',
    ]) {
      url.searchParams.delete(name);
    }
    await route.fulfill({ response: await route.fetch({ url: url.href }) });
  });
}

async function openQuestion(page: Page) {
  await keepAskingTheQuestion(page);
  await page.goto(searchUrl(), { waitUntil: 'domcontentloaded' });
  await expectV2SearchShown(page);
  const question = page.getByTestId('search-refine-question');
  await question.waitFor({ timeout: SEARCH_NAV_TIMEOUT_MS });
  test.skip(
    (await question.getAttribute('data-question')) === 'done',
    'query gives no clarifying question',
  );
  return question;
}

test.skip(!isV2SearchEnabled(), 'v2 search is off on this site');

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
