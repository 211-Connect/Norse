import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { answerResultsQuestion } from './helpers/question';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * After the clarifying question is answered, it leaves the v2 results page
 * and back never reopens the popup. Skips for tenants without v2.
 */

const tenant = getCurrentTenant();

function searchUrl(): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  return url.href;
}

const popup = (page: Page) => page.getByTestId('landing-guide');

async function answerTheQuestion(page: Page) {
  await page.goto(searchUrl(), { waitUntil: 'domcontentloaded' });
  test.skip(!(await answerResultsQuestion(page)), 'no refine question');
}

for (const width of [390, 1280]) {
  test.describe(`v2 answered question at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });
    test.beforeEach(async ({ page }) => answerTheQuestion(page));

    test('the answered question leaves the column and opens no popup', async ({
      page,
    }) => {
      await expect(page.getByTestId('resource-link').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.getByTestId('answered-question')).toHaveCount(0);
      await expect(popup(page)).toHaveCount(0);
    });

    test('browser back opens no answered popup', async ({ page }) => {
      await expect(page.getByTestId('resource-link').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await page.goBack();
      await page.waitForTimeout(3000);
      await expect(popup(page)).toHaveCount(0);
    });
  });
}
