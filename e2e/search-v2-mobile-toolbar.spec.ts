import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * v2 results toolbar at 390: one row, pagination, then Sort, Matches and
 * Filter, a small gap, then Print and Share. Icons only, each with an aria-label, a
 * visible button of about 36 px and a 44 px tap area. At 1280 the toolbar
 * keeps its labelled Sort and has no toolbar Filter button. Skips for
 * tenants without v2.
 */

const tenant = getCurrentTenant();
const TAP_TARGET_PX = 44;

async function openResults(page: Page) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const query = new URLSearchParams({
    query: tenant.broadQuery,
    needs: 'N-FOD-01',
  });
  await page.goto(new URL(`${LOCALE}/search?${query}`, base).href, {
    waitUntil: 'domcontentloaded',
  });
  test.skip(
    !(await page
      .getByTestId('results-bar')
      .waitFor({ timeout: SEARCH_NAV_TIMEOUT_MS })
      .then(() => true)
      .catch(() => false)),
    'tenant has no v2 search',
  );
}

const toolbar = (page: Page) => page.locator('#search-container');
const sortButton = (page: Page) =>
  toolbar(page).getByRole('combobox', { name: /sort by/i });
const filterButton = (page: Page) => page.getByTestId('toolbar-filter');
const printButton = (page: Page) => page.getByTestId('print-directory-btn');
const shareButton = (page: Page) =>
  page.getByTestId('results-bar').getByRole('button', { name: /^share/i });

async function box(locator: ReturnType<Page['locator']>) {
  const b = await locator.boundingBox();
  if (!b) throw new Error('control has no box');
  return b;
}

test.describe('v2 results toolbar at 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('one row: pagination | Sort, Filter | gap | Print, Share', async ({
    page,
  }) => {
    await openResults(page);
    const controls = [
      sortButton(page),
      filterButton(page),
      printButton(page),
      shareButton(page),
    ];
    for (const control of controls) await expect(control).toBeVisible();
    await expect(
      toolbar(page).getByRole('combobox', { name: /matches/i }),
    ).toBeVisible();
    await expect(page.getByTestId('more-tools')).toHaveCount(0);

    const boxes = await Promise.all(controls.map(box));
    const centers = boxes.map((b) => b.y + b.height / 2);
    for (const c of centers) expect(Math.abs(c - centers[0])).toBeLessThan(4);
    for (let i = 1; i < boxes.length; i += 1) {
      expect(boxes[i].x).toBeGreaterThan(
        boxes[i - 1].x + boxes[i - 1].width - 1,
      );
    }
    const gap = (a: number, b: number) =>
      boxes[b].x - (boxes[a].x + boxes[a].width);
    expect(gap(1, 2)).toBeGreaterThan(gap(2, 3));
  });

  test('Filter, Print and Share: icons only, labelled, 36 px visible with a 44 px tap area', async ({
    page,
  }) => {
    await openResults(page);
    await expect(sortButton(page)).toHaveAccessibleName(/sort by/i);
    const named = [
      { control: filterButton(page), name: /filter/i },
      { control: printButton(page), name: /print/i },
      { control: shareButton(page), name: /share/i },
    ];
    for (const { control, name } of named) {
      await expect(control).toHaveAccessibleName(name);
      await expect(control.locator('svg').first()).toBeVisible();
      const b = await box(control);
      expect(b.width).toBeGreaterThanOrEqual(32);
      expect(b.width).toBeLessThanOrEqual(40);
      expect(b.height).toBeGreaterThanOrEqual(32);
      expect(b.height).toBeLessThanOrEqual(40);
      const reach = (TAP_TARGET_PX - b.width) / 2 - 2;
      const cy = b.y + b.height / 2;
      for (const x of [b.x - reach, b.x + b.width + reach]) {
        const hit = await control.evaluate(
          (el, point) =>
            el.contains(document.elementFromPoint(point.x, point.y)),
          { x, y: cy },
        );
        expect(hit, `${String(name)} at x=${x}`).toBe(true);
      }
    }
  });

  test('Filter opens the filter panel', async ({ page }) => {
    await openResults(page);
    await filterButton(page).click();
    await expect(page.locator('#filter-panel')).toBeVisible();
  });
});

test.describe('v2 results toolbar at 1280px', () => {
  test.use({ viewport: { width: 1280, height: 844 } });

  test('one Sort and filter button with Print and Share', async ({ page }) => {
    await openResults(page);
    await expect(sortButton(page)).toHaveCount(0);
    await expect(filterButton(page)).toContainText(/\w/);
    await expect(printButton(page)).toBeVisible();
    await expect(shareButton(page)).toBeVisible();
    await filterButton(page).click();
    await expect(
      page.getByRole('dialog').getByRole('combobox', { name: /sort by/i }),
    ).toBeVisible();
  });
});
