import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  getSearchMap,
  hasWashingtonV2Data,
  LOCALE,
  openTextSearch,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * v2 results on a tablet (768 to 1279 px, by width only). Skips for tenants
 * without v2 search.
 */

const tenant = getCurrentTenant();
const UPRIGHT = [768, 834];
const SIDEWAYS = [1024, 1180];
const LANGUAGES = [LOCALE, 'es'];

test.use({ hasTouch: true });

async function openResults(page: Page, width: number, locale = LOCALE) {
  test.skip(!tenant.areaSearch, 'v2 tenants only');
  await page.setViewportSize({ width, height: 900 });
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const query = new URLSearchParams({
    query: tenant.broadQuery,
    query_type: 'text',
    location: 'Seattle, Washington',
    coords: '-122.3321,47.6062',
  });
  await page.goto(new URL(`${locale}/search?${query}`, base).href, {
    waitUntil: 'domcontentloaded',
  });
  await waitForSearchResultsSettled(page);
  test.skip(
    !(await page.getByTestId('search-inline-input').isVisible()),
    'tenant has no v2 search',
  );
  await expect(firstCard(page)).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  await expect(visible(page, 'matches-select')).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

const box = (page: Page) => page.getByTestId('search-inline-input');
const firstCard = (page: Page) =>
  page
    .getByTestId('resource-link')
    .first()
    .locator('xpath=ancestor::div[@id][1]');
const visible = (page: Page, testId: string) =>
  page.getByTestId(testId).filter({ visible: true });
const results = (page: Page) => page.locator('#search-container');
const viewButton = (page: Page, name: RegExp) =>
  page.getByTestId('results-view-toggle').getByRole('button', { name });
const toolbarButtons = (page: Page): Locator[] => [
  visible(page, 'matches-select'),
  page
    .getByRole('combobox', { name: /sort by|ordenar/i })
    .filter({ visible: true }),
  visible(page, 'toolbar-filter'),
];
const printAndShare = (page: Page): Locator[] => [
  visible(page, 'print-directory-btn'),
  visible(page, 'toolbar-tools').getByRole('button', {
    name: /^(share|compartir)/i,
  }),
];
const placeButton = (page: Page) =>
  page
    .getByRole('button', { name: /^(Change location|Add your location)/ })
    .filter({ visible: true });
const scrollResults = (page: Page) =>
  page.evaluate(() => {
    window.scrollTo(0, 700);
    document.querySelector('#search-container')?.scrollTo(0, 700);
  });

async function expectWholeInView(page: Page, buttons: Locator[]) {
  const width = page.viewportSize()!.width;
  for (const button of buttons) {
    await expect(button).toBeInViewport({ ratio: 1 });
    const rect = (await button.boundingBox())!;
    expect(rect.x + rect.width).toBeLessThanOrEqual(width);
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(width);
}

for (const width of UPRIGHT) {
  // A person holding a tablet upright wants to read a full-width list, open the
  // map when they need it and come back to the same place in the list.
  test(`upright ${width}: a full-width list, a Map button and the same place on return`, async ({
    page,
  }) => {
    await openResults(page, width);
    expect((await firstCard(page).boundingBox())!.width).toBeGreaterThan(
      width - 60,
    );
    await expect(getSearchMap(page)).toBeHidden();
    await page.evaluate(() => window.scrollTo(0, 600));
    const before = await page.evaluate(() => window.scrollY);
    expect(before).toBeGreaterThan(0);
    await viewButton(page, /map/i).tap();
    await expect(getSearchMap(page)).toBeVisible();
    await viewButton(page, /list/i).tap();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(before);
  });
}

for (const width of SIDEWAYS) {
  // A person holding a tablet sideways wants wide cards beside the map, with no
  // filter column that takes the room.
  test(`sideways ${width}: list and map side by side, no left column`, async ({
    page,
  }) => {
    await openResults(page, width);
    const card = (await firstCard(page).boundingBox())!;
    expect(card.width).toBeGreaterThanOrEqual(420);
    await expect(getSearchMap(page)).toBeVisible();
    const map = (await getSearchMap(page).boundingBox())!;
    expect(card.x + card.width).toBeLessThanOrEqual(map.x);
    await expect(visible(page, 'filter-column')).toHaveCount(0);
    await expect(page.getByTestId('results-view-toggle')).toBeHidden();
  });
}

for (const width of [...UPRIGHT, ...SIDEWAYS]) {
  for (const locale of LANGUAGES) {
    // A person with a tablet wants every list control whole and in reach, before
    // and after scrolling, while typing too.
    test(`${width} ${locale}: each toolbar button is whole, closed, open and scrolled`, async ({
      page,
    }) => {
      await openResults(page, width, locale);
      const always = toolbarButtons(page);
      await expectWholeInView(page, [...always, ...printAndShare(page)]);
      await box(page).tap();
      await expectWholeInView(page, always);
      await box(page).blur();
      await scrollResults(page);
      await expectWholeInView(page, [...always, ...printAndShare(page)]);
    });
  }

  // A person in danger on a tablet wants one phone icon that shows 911, 988 and
  // 211 with what each is for, without the buttons opening over the search.
  test(`${width}: the box keeps one phone icon that shows all three lines`, async ({
    page,
  }) => {
    await openResults(page, width);
    await box(page).tap();
    await expect(box(page)).toBeFocused();
    await expect(visible(page, 'always-on-988-link')).toHaveCount(0);
    await visible(page, 'emergency-phone').tap();
    for (const number of ['911', '988', '211']) {
      await expect(visible(page, `always-on-${number}-link`)).toBeVisible();
      await expect(visible(page, `always-on-${number}-help`)).toBeVisible();
    }
  });

  // A person changing their town wants the whole bar for the town, and their
  // typed words back after they pick or cancel.
  test(`${width}: the bar becomes the location field and keeps the typed words`, async ({
    page,
  }) => {
    await openResults(page, width);
    const field = page.getByTestId('location-field').getByRole('combobox');
    await box(page).fill('rent help');
    await box(page).blur();

    await placeButton(page).tap();
    await expect(field).toBeFocused();
    await expect(box(page)).toBeHidden();
    await expect(visible(page, 'emergency-phone')).toBeVisible();
    await field.press('Escape');
    await expect(box(page)).toBeVisible();
    await expect(box(page)).toHaveValue('rent help');

    await placeButton(page).tap();
    await page
      .getByTestId('location-field')
      .getByTestId('search-clear-btn')
      .tap();
    await field.pressSequentially('Tacoma');
    await page
      .getByRole('option', { name: /^Tacoma/ })
      .first()
      .tap();
    await expect(box(page)).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(box(page)).toHaveValue('rent help');
  });
}

for (const width of UPRIGHT) {
  // A person who may be in danger scrolls on and can still answer the question
  // that stays with them; the toolbar does not cover it.
  test(`${width}: the pinned danger question stays answerable`, async ({
    page,
  }) => {
    test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
    await page.setViewportSize({ width, height: 900 });
    await openTextSearch(page, 'I feel unsafe');
    await expect(visible(page, 'crisis-prompt')).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await waitForSearchResultsSettled(page);
    await page.evaluate(() => window.scrollTo(0, 900));
    const pinned = page.locator('[data-pinned]');
    await expect(pinned).toBeVisible();
    await pinned.getByRole('button', { name: 'Yes' }).click({ timeout: 5_000 });
    await expect(page.getByTestId('crisis-card')).toBeVisible();
  });
}

for (const width of [834, 1024]) {
  // A person who wants to print or share the list on a narrow screen finds both
  // in the menu.
  test(`${width}: the menu holds Print and Share`, async ({ page }) => {
    await openResults(page, width);
    await page.getByRole('button', { name: 'Toggle navigation menu' }).tap();
    const menu = page.getByTestId('menu-tools');
    await expect(menu.getByTestId('print-directory-btn')).toBeVisible();
    await expect(menu.getByRole('button', { name: /^share/i })).toBeVisible();
  });
}

for (const width of SIDEWAYS) {
  // A person typing on a sideways tablet wants Sort and Filter to stay, so Print
  // and Share leave the row and do not stack under it.
  test(`sideways ${width}: the open box takes Print and Share out of the toolbar`, async ({
    page,
  }) => {
    await openResults(page, width);
    await box(page).tap();
    await expect(box(page)).toBeFocused();
    await expect(visible(page, 'toolbar-filter')).toBeVisible();
    await expect(visible(page, 'toolbar-tools')).toHaveCount(0);
  });
}

// A person on a phone or a computer keeps the page they know.
test('390 and 1280 keep their own layout', async ({ page }) => {
  await openResults(page, 390);
  await expect(page.getByTestId('results-view-toggle')).toBeVisible();
  await expect(results(page)).toBeVisible();

  await openResults(page, 1280);
  await expect(page.getByTestId('results-view-toggle')).toBeHidden();
  await expect(getSearchMap(page)).toBeVisible();
  await box(page).click();
  await expect(visible(page, 'always-on-988-link')).toBeVisible();
  await expect(visible(page, 'emergency-phone')).toHaveCount(0);
  for (const button of printAndShare(page)) await expect(button).toBeVisible();
});
