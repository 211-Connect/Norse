import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { expect, LOCALE, test } from './helpers';
import { ASYNC_UI_TIMEOUT_MS, SEARCH_NAV_TIMEOUT_MS } from './timeouts';

const SEATTLE =
  'location=Seattle%2C+Washington%2C+United+States&coords=-122.330286%2C47.603243&region=place%3A5363000&sllc=1';

function resultsUrl(extra: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  return new URL(
    `${LOCALE}/search?query=i+need+help&query_type=hybrid&${SEATTLE}&${extra}`,
    base,
  ).href;
}

const matches = (page: Page) =>
  page.getByTestId('matches-select').filter({ visible: true });
const selectedTab = (page: Page) => matches(page).getByRole('combobox');

async function openTabs(page: Page, extra: string) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(resultsUrl(extra), { waitUntil: 'domcontentloaded' });
  await expect(selectedTab(page)).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

async function pickTab(page: Page, name: RegExp) {
  await selectedTab(page).click();
  await page.getByRole('option', { name }).click();
}

test.describe('v2 need tabs: click switches and default tab', () => {
  test('F17: a click on Helps with Legal selects it when the URL carries an urgency answer', async ({
    page,
  }) => {
    await openTabs(page, 'needs=N-LEG%2CN-LRN%2CN-ACC&urgency=soon');
    await pickTab(page, /Legal/);
    await expect(selectedTab(page)).toContainText(/Legal/, {
      timeout: ASYNC_UI_TIMEOUT_MS,
    });
  });

  test('F17: the same click selects Legal without an urgency answer', async ({
    page,
  }) => {
    await openTabs(page, 'needs=N-LEG%2CN-LRN%2CN-ACC');
    await pickTab(page, /Legal/);
    await expect(selectedTab(page)).toContainText(/Legal/, {
      timeout: ASYNC_UI_TIMEOUT_MS,
    });
  });

  test('F15: a picked answer inside one area opens on that area tab', async ({
    page,
  }) => {
    await openTabs(page, 'needs=N-LEG-04');
    await expect(selectedTab(page)).toContainText(/Legal/);
  });

  test('F15: one area with no answer inside it opens on All results', async ({
    page,
  }) => {
    await openTabs(page, 'needs=N-LEG');
    await expect(selectedTab(page)).toContainText(/All results/);
  });

  test('F15: picks in 2+ areas open on Matches all needs when it shows', async ({
    page,
  }) => {
    await openTabs(page, 'needs=N-LEG%2CN-LRN%2CN-ACC');
    await expect(selectedTab(page)).toContainText(/All needs/);
  });
});
