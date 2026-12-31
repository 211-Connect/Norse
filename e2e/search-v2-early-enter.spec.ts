import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { KEYBOARD_UI_STABILITY_MS, SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** A search typed before the results page is ready still starts. */

const tenant = getCurrentTenant();
const TYPED = 'rent help';
const PLACE = 'Seattle, Washington';

function pageUrl(path: string): URL {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  return new URL(`${LOCALE}/${path}`, base);
}

function searchUrl(query: string): string {
  const url = pageUrl('search');
  url.searchParams.set('query', query);
  url.searchParams.set('query_label', query);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', PLACE);
  url.searchParams.set('coords', '-122.3321,47.6062');
  return url.href;
}

function topicSearchUrl(): string {
  const url = new URL(searchUrl('BD-1800.2000'));
  url.searchParams.set('query_label', 'Food pantries');
  url.searchParams.set('query_type', 'taxonomy');
  return url.href;
}

async function openBeforeReady(
  page: Page,
  url = searchUrl('food'),
  testId = 'search-inline-input',
) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/_next/static/**/*.js', async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto(url, { waitUntil: 'commit' });
  const box = page.getByTestId(testId);
  await box.selectText();
  return { box, release };
}

async function typeBeforeReady(page: Page) {
  const opened = await openBeforeReady(page);
  await page.keyboard.type(TYPED);
  return opened;
}

const ready = (page: Page, testId = 'search-inline-input') =>
  page.waitForFunction(
    (id) =>
      Object.keys(document.querySelector(`[data-testid="${id}"]`) ?? {}).some(
        (key) => key.startsWith('__reactProps'),
      ),
    testId,
  );

async function expectSearchFor(page: Page, query: string) {
  await expect(page).toHaveURL(
    (url) => url.searchParams.get('query') === query,
    { timeout: SEARCH_NAV_TIMEOUT_MS },
  );
  expect(new URL(page.url()).searchParams.get('location')).toBe(PLACE);
  await expect(page.getByTestId('search-inline-input')).toHaveValue(query);
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test.describe(`before the page is ready at ${viewport.width}px`, () => {
    test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
    test.use({ viewport });

    test('typed words and Enter start that search', async ({ page }) => {
      const { release } = await typeBeforeReady(page);
      await page.keyboard.press('Enter');
      release();
      await expectSearchFor(page, TYPED);
    });

    test('typed words and a press on the arrow start that search', async ({
      page,
    }) => {
      const { release } = await typeBeforeReady(page);
      await page
        .getByTestId('results-search-submit')
        .click({ noWaitAfter: true });
      release();
      await expectSearchFor(page, TYPED);
    });

    test('typed words without Enter stay and start no search', async ({
      page,
    }) => {
      const { box, release } = await typeBeforeReady(page);
      release();
      await ready(page);
      await page.waitForTimeout(KEYBOARD_UI_STABILITY_MS);
      await expect(box).toHaveValue(TYPED);
      expect(new URL(page.url()).searchParams.get('query')).toBe('food');
    });

    test('a box cleared before the page is ready stays empty', async ({
      page,
    }) => {
      const { box, release } = await openBeforeReady(page);
      await page.keyboard.press('Backspace');
      release();
      await ready(page);
      await page.waitForTimeout(KEYBOARD_UI_STABILITY_MS);
      await expect(box).toHaveValue('');
    });

    test('Enter on an untouched topic search keeps the topic', async ({
      page,
    }) => {
      const { release } = await openBeforeReady(page, topicSearchUrl());
      await page.keyboard.press('Enter');
      release();
      await ready(page);
      await page.waitForTimeout(KEYBOARD_UI_STABILITY_MS);
      const params = new URL(page.url()).searchParams;
      expect(params.get('query')).toBe('BD-1800.2000');
      expect(params.get('query_type')).toBe('taxonomy');
    });

    for (const [how, send] of [
      ['Enter', (page: Page) => page.keyboard.press('Enter')],
      [
        'a press on the arrow',
        (page: Page) =>
          page.getByTestId('landing-submit').click({ noWaitAfter: true }),
      ],
    ] as const) {
      test(`on the start page, typed words and ${how} start that search`, async ({
        page,
      }) => {
        const { release } = await openBeforeReady(
          page,
          pageUrl('find').href,
          'landing-input',
        );
        await page.keyboard.type(TYPED);
        await send(page);
        release();
        await expect(page).toHaveURL(
          (url) => url.searchParams.get('query') === TYPED,
          { timeout: SEARCH_NAV_TIMEOUT_MS },
        );
      });
    }
  });
}
