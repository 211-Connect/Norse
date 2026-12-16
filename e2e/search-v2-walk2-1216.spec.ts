import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  expect,
  getSearchMap,
  LOCALE,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import { ASYNC_UI_TIMEOUT_MS } from './timeouts';

const WIDTHS = [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
];
const STYLE_URL = 'https://maps.c211.io/styles/default.json';

async function openResults(
  page: Page,
  extra: Record<string, string> = {},
  query = 'food',
) {
  const url = new URL(
    `${LOCALE}/search`,
    baseURL.endsWith('/') ? baseURL : `${baseURL}/`,
  );
  const params = {
    query,
    query_type: 'text',
    location: 'Seattle',
    coords: '-122.3321,47.6062',
    ...extra,
  };
  for (const [key, value] of Object.entries(params))
    url.searchParams.set(key, value);
  await page.goto(url.href);
  if (extra.view !== 'map') await waitForSearchResultsSettled(page);
}

const question = (page: Page) =>
  page.locator('[data-testid="search-refine-question"]:visible');
const answers = (page: Page) =>
  question(page).locator('[data-testid="option-card"] button');

async function pageScroll(page: Page, by: number) {
  await page.mouse.move(200, 500);
  for (let step = 0; step < 6; step++) await page.mouse.wheel(0, by / 6);
}

for (const size of WIDTHS) {
  test.describe(`walk 2 at ${size.width}`, () => {
    test.use({ viewport: size });

    test('the blocking question is tinted, short when pinned, and ticks show only once picked', async ({
      page,
    }) => {
      await openResults(page);
      const box = question(page);
      await expect(box).toBeVisible({ timeout: ASYNC_UI_TIMEOUT_MS });
      const color = await box.evaluate(
        (el) => getComputedStyle(el).backgroundColor,
      );
      expect(color).not.toBe('rgb(255, 255, 255)');
      const more = box.getByTestId('show-more-options');
      const lastAnswer = answers(page).last();
      expect((await more.boundingBox())!.y).toBeGreaterThanOrEqual(
        (await lastAnswer.boundingBox())!.y,
      );
      await answers(page).first().click();
      await expect(more).toHaveCount(0);
      await expect(box.getByTestId('refine-continue')).toBeVisible();
      await answers(page).first().click();

      await pageScroll(page, 2400);
      const pinned = page.locator('[data-pinned]:visible');
      await expect(pinned).toBeVisible();
      await expect(pinned.getByTestId('answers-info')).toHaveCount(0);
      const toggle = pinned.getByTestId('refine-toggle');
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(pinned).toContainText('Click to expand');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(pinned).toContainText('Collapse');
      const first = pinned
        .locator('[data-testid="option-card"] button')
        .first();
      await expect(first).toHaveText('Money');
      await expect(first).toHaveAttribute('aria-pressed', 'false');
      await expect(first.locator('span[aria-hidden]')).toHaveCount(0);
      await first.click();
      await expect(first).toHaveAttribute('aria-pressed', 'true');
      await expect(first.locator('span[aria-hidden]')).toHaveCount(1);
      await expect(pinned.getByTestId('refine-continue')).toBeVisible();
    });

    test('How soon sticks, hides Later, and its whole bar opens it', async ({
      page,
    }) => {
      await openResults(page, { needs: 'N-FOD-01' });
      const box = question(page);
      await expect(box).toHaveAttribute('data-question', /urgency/, {
        timeout: ASYNC_UI_TIMEOUT_MS,
      });
      await expect(answers(page)).toHaveText([
        'Today',
        'This week',
        'Planning ahead',
      ]);
      const toggle = box.getByTestId('refine-toggle');
      await box.click({
        position: { x: (await box.boundingBox())!.width - 8, y: 20 },
      });
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await box.getByTestId('show-more-options').click();
      await expect(answers(page)).toHaveCount(4);
      await toggle.press('Enter');
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');

      await pageScroll(page, 2400);
      await expect(page.locator('[data-pinned]:visible')).toBeInViewport();
    });

    test('the map loads after its style fails once, with the legend bottom left', async ({
      page,
    }) => {
      let failed = false;
      await page.route(STYLE_URL, (route) => {
        if (failed) return route.continue();
        failed = true;
        return route.abort();
      });
      await openResults(page, size.width < 768 ? { view: 'map' } : {});
      const map = getSearchMap(page);
      await expect(
        map.locator('[data-zoom]').or(map.and(page.locator('[data-zoom]'))),
      ).toBeAttached({
        timeout: ASYNC_UI_TIMEOUT_MS,
      });
      expect(failed).toBe(true);
      const legend = (await page.locator('.map-legend').boundingBox())!;
      const area = (await map.boundingBox())!;
      expect(legend.x - area.x).toBeLessThan(24);
      expect(legend.y + legend.height).toBeGreaterThan(
        area.y + area.height - 90,
      );
    });

    test('the map header is one sentence with a linked place and radius', async ({
      page,
    }) => {
      await openResults(page, { region: 'place:5363000' });
      const sentence = page.locator(
        '[data-testid="search-serving-sentence"]:visible',
      );
      await expect(sentence).toContainText(
        /Showing results that serve\s*Seattle.*within city limits/,
      );
      await expect(sentence.locator('svg:visible')).toHaveCount(0);
      await sentence.locator('#distance-select-trigger').click();
      await page.getByRole('option').nth(1).click();
      await expect(sentence).toContainText(/and \d+ miles? around it/);
      await sentence.getByRole('button', { name: /Change location/ }).click();
      await expect(
        page.locator('[role="combobox"]:visible').first(),
      ).toBeVisible();
    });
  });
}

test('Sort and filter is as tall as Matches on a computer', async ({
  page,
}) => {
  await page.setViewportSize(WIDTHS[1]);
  await openResults(page);
  const filter = (await page
    .getByTestId('toolbar-filter')
    .filter({ visible: true })
    .boundingBox())!;
  const matches = (await page
    .locator('[data-testid="matches-select"]:visible')
    .locator('button, p:not(.sr-only)')
    .first()
    .boundingBox())!;
  expect(Math.abs(filter.height - matches.height)).toBeLessThanOrEqual(1);
});
