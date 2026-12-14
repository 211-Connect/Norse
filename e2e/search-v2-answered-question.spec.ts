import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * After the clarifying question is answered, it leaves the v2 results page
 * and back never reopens the popup. Skips for tenants without v2.
 */

const tenant = getCurrentTenant();

function findUrl(): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  return new URL(`${LOCALE}/find`, base).href;
}

const popup = (page: Page) => page.getByTestId('landing-guide');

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
  const seeResults = page.getByTestId('guide-see-results');
  await expect(async () => {
    if (await seeResults.isVisible()) await seeResults.click();
    await expect(page).toHaveURL(/\/search\?/, { timeout: 2000 });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  await expect(page).toHaveURL(/\/search\?.*needs=/, {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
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

test("'Not now' and the results button share one row on /find", async ({
  page,
}) => {
  await page.goto(`${findUrl()}?query=food+and+rent`, {
    waitUntil: 'networkidle',
  });
  const notNow = page.getByTestId('guide-location-not-now');
  test.skip(!(await notNow.isVisible()), 'no location step for this tenant');
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const left = await notNow.boundingBox();
    const right = await page.getByTestId('guide-see-results').boundingBox();
    expect(right?.y).toBe(left?.y);
  }
});
