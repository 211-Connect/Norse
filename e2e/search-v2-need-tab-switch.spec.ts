import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { expect, LOCALE, test, isV2SearchEnabled } from './helpers';
import { ASYNC_UI_TIMEOUT_MS, SEARCH_NAV_TIMEOUT_MS } from './timeouts';

test.skip(!isV2SearchEnabled(), 'This site runs v1 search');

const SEATTLE =
  'location=Seattle%2C+Washington%2C+United+States&coords=-122.330286%2C47.603243&region=place%3A5363000&sllc=1';

function resultsUrl(extra: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  return new URL(
    `${LOCALE}/search?query=i+need+help&query_type=hybrid&${SEATTLE}&${extra}`,
    base,
  ).href;
}

const tabRow = (page: Page) => page.getByTestId('need-tabs-row');
const selectedTab = (page: Page) =>
  tabRow(page).locator('[role=tab][aria-selected=true]');

async function openTabs(page: Page, extra: string) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(resultsUrl(extra), { waitUntil: 'domcontentloaded' });
  await expect(tabRow(page).getByRole('tab').first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

test.describe('v2 need tabs: click switches and default tab', () => {
  test('F17: a click on Helps with Legal selects it when the URL carries an urgency answer', async ({
    page,
  }) => {
    await openTabs(page, 'needs=N-LEG%2CN-LRN%2CN-ACC&urgency=soon');
    await tabRow(page).getByRole('tab', { name: /Legal/ }).click();
    await expect(selectedTab(page)).toHaveText(/Legal/, {
      timeout: ASYNC_UI_TIMEOUT_MS,
    });
  });

  test('F17: the same click selects Legal without an urgency answer', async ({
    page,
  }) => {
    await openTabs(page, 'needs=N-LEG%2CN-LRN%2CN-ACC');
    await tabRow(page).getByRole('tab', { name: /Legal/ }).click();
    await expect(selectedTab(page)).toHaveText(/Legal/, {
      timeout: ASYNC_UI_TIMEOUT_MS,
    });
  });

  test('F15: one picked area opens on that area tab', async ({ page }) => {
    await openTabs(page, 'needs=N-LEG');
    await expect(selectedTab(page)).toHaveText(/Legal/);
  });

  test('F15: picks in 2+ areas open on Matches all needs when it shows', async ({
    page,
  }) => {
    await openTabs(page, 'needs=N-LEG%2CN-LRN%2CN-ACC');
    await expect(selectedTab(page)).toHaveText(/Matches all needs/);
  });
});
