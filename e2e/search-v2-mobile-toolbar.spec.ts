import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * v2 results toolbar at 390: one row, pagination, then Sort and Filter, a
 * small gap, then Print and Share. Icons only, each with an aria-label, a
 * visible button of about 36 px and a 44 px tap area. At 1280 the toolbar
 * keeps its labelled Sort and has no toolbar Filter button. Skips for
 * tenants without v2.
 */

const tenant = getCurrentTenant();
const TAP_TARGET_PX = 44;

async function openResults(page: Page) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  await page.goto(new URL(`${LOCALE}/find`, base).href, {
    waitUntil: 'domcontentloaded',
  });
  const input = page.getByTestId('landing-input');
  test.skip(
    !(await input
      .waitFor({ timeout: UI_SHELL_TIMEOUT_MS })
      .then(() => true)
      .catch(() => false)),
    'tenant has no v2 search',
  );
  const popup = page.getByTestId('landing-guide');
  await expect(async () => {
    await input.fill(tenant.broadQuery);
    await page.getByTestId('landing-submit').click();
    await expect(popup).toBeVisible();
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  const notNow = page.getByTestId('guide-location-not-now');
  const group = popup.getByRole('group');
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

const toolbar = (page: Page) => page.locator('#search-container');
const sortButton = (page: Page) =>
  toolbar(page).getByRole('combobox', { name: /sort by/i });
const filterButton = (page: Page) => page.getByTestId('toolbar-filter');
const printButton = (page: Page) => page.getByTestId('print-directory-btn');
const shareButton = (page: Page) =>
  toolbar(page).getByRole('button', { name: /^share/i });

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
    expect(gap(1, 2)).toBeGreaterThan(gap(0, 1));
    expect(gap(1, 2)).toBeGreaterThan(gap(2, 3));
  });

  test('icons only, labelled, 36 px visible with a 44 px tap area', async ({
    page,
  }) => {
    await openResults(page);
    const named = [
      { control: sortButton(page), name: /sort by/i },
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

  test('keeps the labelled Sort, Print and Share; no toolbar Filter', async ({
    page,
  }) => {
    await openResults(page);
    await expect(sortButton(page)).toBeVisible();
    await expect(sortButton(page)).toContainText(/\w/);
    await expect(printButton(page)).toBeVisible();
    await expect(shareButton(page)).toBeVisible();
    await expect(filterButton(page)).toBeHidden();
  });
});
