import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** Walk notes 12-09 and 12-20 (phone list view): the site header scrolls away and stays away; the search box stays at the top and the pinned question sits under it. */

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
  const question = page.getByTestId('search-refine-question');
  await question.waitFor({ timeout: SEARCH_NAV_TIMEOUT_MS });
  test.skip(
    (await question.getAttribute('data-question')) === 'done',
    'query gives no clarifying question',
  );
  return question;
}

test.describe('v2 sticky question at 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  // A phone user who scrolls back up keeps the room for results: the site
  // header stays away, and the question never covers the search box.
  test('(a) the header stays away and the question stays under the search box', async ({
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

    const box = page.getByTestId('search-sticky-bar');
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
    expect(up.header?.bottom).toBeLessThanOrEqual(0);
    expect(up.pinned).toBe(true);
    const bar = (await box.boundingBox())!;
    expect(bar.y).toBeGreaterThanOrEqual(0);
    expect(up.question!.top).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
  });
});
