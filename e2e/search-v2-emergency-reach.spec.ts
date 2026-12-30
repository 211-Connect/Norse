import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test, waitForPageStabilized } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** 911 and 988 stay in reach on every new search page, before and after a scroll. */

const tenant = getCurrentTenant();

function pageUrl(path: string, query?: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}${path}`, base);
  if (query) {
    url.searchParams.set('query', query);
    url.searchParams.set('query_type', 'text');
    url.searchParams.set('location', 'Seattle');
    url.searchParams.set('coords', '-122.3321,47.6062');
  }
  return url.href;
}

function reach(page: Page): Promise<string> {
  return page.evaluate(() => {
    const onTop = (selector: string) =>
      [...document.querySelectorAll(selector)].some((element) => {
        const box = element.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) return false;
        const hit = document.elementFromPoint(
          box.x + box.width / 2,
          box.y + box.height / 2,
        );
        return !!hit && element.contains(hit);
      });
    if (onTop('[data-testid="emergency-phone"]')) return 'icon';
    if (onTop('a[href="tel:911"]') && onTop('a[href="tel:988"]'))
      return 'links';
    return 'none';
  });
}

async function scrollDown(page: Page) {
  await page.evaluate(() => {
    for (const element of [
      document.scrollingElement!,
      ...document.querySelectorAll('*'),
    ]) {
      if (element.scrollHeight > element.clientHeight + 1) {
        const { overflowY } = getComputedStyle(element);
        if (
          element === document.scrollingElement ||
          /auto|scroll/.test(overflowY)
        ) {
          element.scrollTop = element.scrollHeight;
        }
      }
    }
  });
}

async function expectReach(page: Page, state: string) {
  await waitForPageStabilized(page);
  await expect.soft
    .poll(() => reach(page), { message: `${state}, before a scroll` })
    .not.toBe('none');
  await scrollDown(page);
  await waitForPageStabilized(page);
  await expect.soft
    .poll(() => reach(page), { message: `${state}, after a scroll` })
    .not.toBe('none');
  if ((await reach(page)) === 'icon') {
    await page.evaluate(() => {
      for (const icon of document.querySelectorAll<HTMLElement>(
        '[data-testid="emergency-phone"]',
      )) {
        const box = icon.getBoundingClientRect();
        const hit = document.elementFromPoint(
          box.x + box.width / 2,
          box.y + box.height / 2,
        );
        if (hit && icon.contains(hit)) return icon.click();
      }
    });
    await expect.soft
      .poll(() => reach(page), { message: `${state}, icon still there` })
      .toBe('icon');
    for (const number of ['911', '988']) {
      await expect
        .soft(
          page.locator(`a[href="tel:${number}"]`).filter({ visible: true }),
          `${state}: the icon opens ${number}`,
        )
        .not.toHaveCount(0);
    }
    await page.keyboard.press('Escape');
  }
}

async function openResults(page: Page) {
  await page.goto(pageUrl('/search', tenant.broadQuery));
  await expect(
    page.getByTestId('search-refine-question').filter({ visible: true }),
  ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
}

for (const width of [390, 768, 1280, 1440]) {
  test.describe(`at ${width}px`, () => {
    test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
    test.use({ viewport: { width, height: width < 768 ? 844 : 800 } });

    test('start page', async ({ page }) => {
      await page.goto(pageUrl(''));
      await expect(
        page.getByRole('button', { name: 'Open search dialog' }),
      ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      // Known fault (ISS-3196): the home page has no 911 or 988.
      test.fail();
      await expectReach(page, 'start page');
    });

    test('find guide', async ({ page }) => {
      await page.goto(pageUrl('/find'));
      await expectReach(page, 'find guide');
    });

    test('results with a question open', async ({ page }) => {
      await openResults(page);
      await expectReach(page, 'results');
    });

    test('map view', async ({ page }) => {
      test.skip(width >= 768, 'The map sits beside the results');
      await openResults(page);
      await page
        .getByTestId('results-view-toggle')
        .getByRole('button', { name: /map/i })
        .click();
      await expectReach(page, 'map view');
    });

    test('filters open', async ({ page }) => {
      test.skip(width >= 1440, 'This width has no filters button');
      await openResults(page);
      await page
        .getByTestId('toolbar-filter')
        .filter({ visible: true })
        .click();
      await expect(page.getByRole('dialog')).toBeVisible();
      // Known fault (ISS-3196): the open filter sheet covers the phone icon.
      test.fail();
      await expectReach(page, 'filters open');
    });
  });
}
