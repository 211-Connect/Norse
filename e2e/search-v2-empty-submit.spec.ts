import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  getCurrentTenant,
  getLandingPagesFixtureForCurrentTenant,
  type PointPick,
} from './fixtures/tenants';
import { expect, isV2SearchEnabled, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** Skips for tenants without the v2 landing page. */

for (const width of [390, 1280]) {
  // A person who sends the empty search box sees all services, not an error.
  test.describe(`empty submit at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });
    test.setTimeout(120_000);

    // Fails 2026-12-24 (Norse ac7337924, Norse-API bc6fc22d): (390 and 1280) an empty "Tell us what you need" box does not reach the results page in 40 s. Also fails on development; cause not examined.
    test('an empty "Tell us what you need" box runs the search with no error', async ({
      page,
    }) => {
      const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
      await page.goto(new URL(`${LOCALE}/find`, base).href, {
        waitUntil: 'networkidle',
      });
      const input = page.getByTestId('landing-input');
      test.skip(!(await input.isVisible()), 'no v2 landing');
      await expect(input).toHaveValue('');
      await page.getByTestId('landing-submit').click();
      await page.waitForURL(/\/search(\?|$)/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.locator('#search-results-heading')).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      expect(new URL(page.url()).searchParams.has('query')).toBe(false);
      await expect(
        page.locator('[role=alert]:not(#__next-route-announcer__)'),
      ).toHaveCount(0);
    });
  });
}

const areas = getCurrentTenant().areaSearch;

async function openEmptyResults(page: Page) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  await page.goto(new URL(`${LOCALE}/search`, base).href, {
    waitUntil: 'domcontentloaded',
  });
  const input = page.getByTestId('search-inline-input');
  await expect(input).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  await expect(input).toHaveValue('');
}

async function pickPlaceInBox(page: Page, { typed, suggestion }: PointPick) {
  await page.getByTestId('search-inline-input').click();
  await page
    .getByRole('button', { name: /^(Change location|Add your location)/ })
    .click();
  await expect(page.locator('input:focus')).toHaveAttribute('role', 'combobox');
  await page.keyboard.type(typed);
  await page.getByRole('option', { name: suggestion, exact: true }).click();
}

for (const width of [390, 1280]) {
  test.describe(`a place picked after an empty search at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });
    test.setTimeout(120_000);

    test('runs the search for that place', async ({ page }) => {
      test.skip(!isV2SearchEnabled(), 'the site has no v2 search');
      test.skip(!areas.city, 'needs WA-style area fixtures');
      await openEmptyResults(page);
      await pickPlaceInBox(page, areas.city!);
      await expect
        .poll(() => new URL(page.url()).searchParams.get('location'), {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        })
        .toBe(areas.city!.suggestion);
      expect(new URL(page.url()).searchParams.has('query')).toBe(false);
      await expect(page.locator('#search-results-heading')).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
    });
  });
}

for (const width of [390, 1280]) {
  test.describe(`an emptied box after a typed search at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });
    test.setTimeout(120_000);

    test('lists all services again instead of the old results', async ({
      page,
    }) => {
      test.skip(!isV2SearchEnabled(), 'the site has no v2 search');
      test.skip(!areas.city, 'needs WA-style area fixtures');
      await openEmptyResults(page);
      await pickPlaceInBox(page, areas.city!);
      await expect(page.getByTestId('result-rank').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      const input = page.getByTestId('search-inline-input');
      await expect(async () => {
        await input.fill('food');
        await input.press('Enter');
        expect(new URL(page.url()).searchParams.get('query')).toBe('food');
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(page.getByTestId('result-rank').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await input.fill('');
      await input.press('Enter');
      await expect
        .poll(() => new URL(page.url()).searchParams.has('query'), {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        })
        .toBe(false);
      await expect(page.getByTestId('result-rank').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.getByTestId('v2-results-loading')).toHaveCount(0);
    });
  });
}

for (const width of [390, 1280]) {
  test.describe(`a place picked on a topic page with a cleared box at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });
    test.setTimeout(120_000);

    // Fails 2026-12-24 (Norse ac7337924, Norse-API bc6fc22d): (390 and 1280) after a place is picked on a topic page, the expected topic page content does not show. Also fails on development; cause not examined.
    test('stays on the topic page', async ({ page }) => {
      test.skip(!isV2SearchEnabled(), 'the site has no v2 search');
      const topic = getLandingPagesFixtureForCurrentTenant();
      test.skip(!topic, 'the site has no topic pages');
      test.skip(!areas.city, 'needs WA-style area fixtures');
      const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
      const topicUrl = new URL(`${LOCALE}/${topic!.topicSlug}`, base);
      await page.goto(topicUrl.href, { waitUntil: 'networkidle' });
      const topicPath = new URL(page.url()).pathname;
      const input = page.getByTestId('search-inline-input');
      await expect(input).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await input.fill('');
      await pickPlaceInBox(page, areas.city!);
      await expect(
        page.getByRole('option', { name: areas.city!.suggestion, exact: true }),
      ).toHaveCount(0);
      await page.waitForTimeout(3_000);
      expect(new URL(page.url()).pathname).toBe(topicPath);
    });
  });
}
