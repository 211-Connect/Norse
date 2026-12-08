import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * After the clarifying question is answered, its options stay beside the v2
 * results and back never reopens the popup. Skips for tenants without v2.
 */

const tenant = getCurrentTenant();

function findUrl(): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  return new URL(`${LOCALE}/find`, base).href;
}

const popup = (page: Page) => page.getByTestId('landing-guide');
const answered = (page: Page) => page.getByTestId('answered-question');
const options = (page: Page) => answered(page).locator('[aria-pressed]');
const needs = (page: Page) => new URL(page.url()).searchParams.get('needs');

async function answerTheQuestion(page: Page) {
  await page.goto(findUrl(), { waitUntil: 'domcontentloaded' });
  const input = page.getByTestId('landing-input');
  test.skip(
    !(await input
      .waitFor({ timeout: UI_SHELL_TIMEOUT_MS })
      .then(() => true)
      .catch(() => false)),
    'tenant has no v2 search',
  );
  await expect(async () => {
    await input.fill(tenant.broadQuery);
    await page.getByTestId('landing-submit').click();
    await expect(popup(page)).toBeVisible();
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });

  const notNow = page.getByTestId('guide-location-not-now');
  const group = popup(page).getByRole('group');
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
  test.describe(`v2 answered question at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });
    test.beforeEach(async ({ page }) => answerTheQuestion(page));

    test('its options show inline and change the results', async ({ page }) => {
      await expect(options(page).first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(popup(page)).toHaveCount(0);
      await expect(options(page).first()).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      const before = needs(page);
      await options(page).nth(1).click();
      await expect
        .poll(() => needs(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
        .not.toBe(before);
    });

    test('the back chevron has no text and opens no popup', async ({
      page,
    }) => {
      const back = page.getByTestId('refine-back');
      await expect(back).toHaveText('', { timeout: SEARCH_NAV_TIMEOUT_MS });
      await back.click();
      await expect
        .poll(() => needs(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
        .toBeNull();
      await expect(page.getByTestId('search-refine-question')).toBeVisible();
      await expect(popup(page)).toHaveCount(0);
      expect(page.url()).not.toContain('refine=1');
    });

    test('browser back opens no answered popup', async ({ page }) => {
      await expect(answered(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await page.goBack();
      await page.waitForTimeout(3000);
      await expect(popup(page)).toHaveCount(0);
    });
  });
}
