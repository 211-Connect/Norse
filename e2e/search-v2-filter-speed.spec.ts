import type { Page, Request } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  expect,
  isV2SearchEnabled,
  LOCALE,
  openFilterGroups,
  openFilters,
  settledBox,
  test,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * A filter click commits at once and the browser fetches the answer: no page
 * round trip waits on the server, the unfiltered pins are not fetched again,
 * and the reverse-geocode server action runs at most once per click.
 * Skips for tenants without v2.
 */

const PLACE = 'location=Seattle&coords=-122.3321,47.6062';

function searchUrl(params: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  return new URL(`${LOCALE}/search?${params}`, base).href;
}

const cardIds = (page: Page) =>
  page
    .locator('[data-search-result] [id]')
    .evaluateAll((nodes) => nodes.map((node) => node.id).join('|'));

function countRequests(page: Page) {
  const counts = { v2: 0, pinsUnfiltered: 0, pinsFiltered: 0, actions: 0 };
  page.on('request', (request: Request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith('/api/v2-search')) counts.v2 += 1;
    if (url.pathname.endsWith('/api/search-pins')) {
      if (/filters/.test(decodeURIComponent(url.search)))
        counts.pinsFiltered += 1;
      else counts.pinsUnfiltered += 1;
    }
    if (request.method() === 'POST' && request.headers()['next-action']) {
      counts.actions += 1;
    }
  });
  return counts;
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`filter click speed at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('a filter click is fetched by the browser and wastes no calls', async ({
      page,
    }) => {
      await page.route(/^(tel|sms):/, (route) => route.abort());
      await page.goto(searchUrl(`query=food&${PLACE}`));
      test.skip(
        !(await page
          .getByTestId('search-inline-input')
          .waitFor({ timeout: SEARCH_NAV_TIMEOUT_MS })
          .then(() => true)
          .catch(() => false)),
        'tenant has no v2 search',
      );
      const filterButton = page.getByRole('button', {
        name: /^(sort and )?filter$/i,
      });
      const options = page.locator('button[role=checkbox]:visible');
      await expect(async () => {
        if (await filterButton.isVisible()) await filterButton.click();
        await openFilterGroups(page);
        await expect(options.nth(0)).toBeVisible({ timeout: 3000 });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(async () => {
        expect((await cardIds(page)).length).toBeGreaterThan(0);
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await page.waitForLoadState('networkidle').catch(() => undefined);

      const before = await cardIds(page);
      const counts = countRequests(page);
      const start = Date.now();
      await options.nth(0).click();
      await expect(async () => {
        expect(await cardIds(page)).not.toBe(before);
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS * 2, intervals: [25] });
      const ms = Date.now() - start;
      await page.waitForLoadState('networkidle').catch(() => undefined);

      console.log(
        `FILTER-SPEED width=${viewport.width} ms=${ms} v2Api=${counts.v2} pinsUnfiltered=${counts.pinsUnfiltered} pinsFiltered=${counts.pinsFiltered} serverActions=${counts.actions}`,
      );
      expect(
        counts.v2,
        'the browser fetches the filtered search',
      ).toBeGreaterThan(0);
      expect(
        counts.pinsUnfiltered,
        'unfiltered pins are not fetched again',
      ).toBe(0);
      expect(
        counts.actions,
        'reverse geocode runs at most once',
      ).toBeLessThanOrEqual(1);
    });
  });
}

const SLOW_ANSWER_MS = 4000;

// A person who picks a filter on a slow line wants to see that the counts are
// still on their way, with the list staying where it is under their finger.
for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test(`at ${viewport.width}px the filter list shows that it loads after a click`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto(searchUrl(`query=food&${PLACE}`));
    test.skip(!isV2SearchEnabled(), 'tenant has no v2 search');

    const options = page.locator('button[role=checkbox]:visible');
    await openFilters(page);
    await openFilterGroups(page);
    await expect(options.nth(0)).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await page.waitForLoadState('networkidle').catch(() => undefined);

    const loadingNames = page.locator('[data-loading]:visible');
    const status = page.getByText('Loading filters…').filter({ visible: true });
    const places = () =>
      options.evaluateAll((boxes) =>
        boxes.map((box) => JSON.stringify(box.getBoundingClientRect())),
      );
    await expect(loadingNames).toHaveCount(0);
    await settledBox(options.nth(0));
    const before = await places();

    await page.route('**/api/v2-search**', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, SLOW_ANSWER_MS));
      await route.continue();
    });
    const picked = options.nth(0);
    const id = await picked.getAttribute('id');
    await picked.click();

    await expect(picked).toBeChecked();
    await expect(status, 'a screen reader hears it').toHaveRole('status');
    await expect(
      page.locator('[aria-busy=true]:visible').filter({ has: options }),
    ).toHaveCount(1);
    await expect(loadingNames.first()).toBeVisible();
    await expect(
      page.locator(`label[for="${id}"]:visible [data-loading]`),
      'the picked choice stays readable',
    ).toHaveCount(0);
    expect(await places(), 'the list does not jump').toEqual(before);

    const second = options.nth(1);
    const secondId = await second.getAttribute('id');
    await second.click();
    await expect(second).toBeChecked();
    await expect(loadingNames.first()).toBeVisible();
    for (const clickedId of [id, secondId]) {
      await expect(
        page.locator(`label[for="${clickedId}"]:visible [data-loading]`),
        'each picked choice stays readable',
      ).toHaveCount(0);
    }

    await expect(status).toHaveCount(0, {
      timeout: SLOW_ANSWER_MS + SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(loadingNames).toHaveCount(0);
  });
}
