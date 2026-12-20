import type { Page } from '@playwright/test';

import { getCurrentTenant } from './fixtures/tenants';
import {
  chooseView,
  expect,
  expectKnownProductFault,
  expectV2SearchShown,
  expectWalkStateKept,
  isV2SearchEnabled,
  LOCALE,
  newBypassContext,
  openFilterGroups,
  openShareDialogAndGetShortUrl,
  openShortUrlInNewPage,
  searchResultsUrl,
  siteUrl,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import {
  AUTOCOMPLETE_TIMEOUT_MS,
  SEARCH_NAV_TIMEOUT_MS,
  STAYS_STILL_MS,
} from './timeouts';

/**
 * Back, reload and share keep what the visitor set (walk 7).
 *
 * Phone sticky stack (rule d2612-b8b4, 12-16): the site header shrinks and
 * stays, the search bar stops at its bottom, the question stops at the bottom
 * of the search bar. The back control left in 12-10 B7. Skips for tenants without v2.
 */

const tenant = getCurrentTenant();

test.skip(!isV2SearchEnabled(), 'This site runs v1 search');

function searchUrl(): string {
  const url = new URL(siteUrl(`${LOCALE}/search`));
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('query_type', 'hybrid');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  return url.href;
}

async function keepAskingTheQuestion(page: Page) {
  await page.route('**/api/v2-search**', async (route) => {
    const url = new URL(route.request().url());
    for (const name of [
      'asked',
      'needs',
      'not_needed',
      'unanswered',
      'passed_needs',
    ]) {
      url.searchParams.delete(name);
    }
    await route.fulfill({ response: await route.fetch({ url: url.href }) });
  });
}

async function openQuestion(page: Page) {
  await keepAskingTheQuestion(page);
  await page.goto(searchUrl(), { waitUntil: 'domcontentloaded' });
  await expectV2SearchShown(page);
  const question = page.getByTestId('search-refine-question');
  await question.waitFor({ timeout: SEARCH_NAV_TIMEOUT_MS });
  test.skip(
    (await question.getAttribute('data-question')) === 'done',
    'query gives no clarifying question',
  );
  return question;
}

const PHONE_VIEWPORT_HEIGHT = 844;
const PHONE_MAX_WIDTH_PX = 768;

async function scrollPinnedQuestion(page: Page) {
  await openQuestion(page);
  await expect(page.getByTestId('resource-link').first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  const readBoxes = () =>
    page.evaluate(() => {
      const rect = (el: Element | null) => {
        const r = el?.getBoundingClientRect();
        return r ? { top: r.top, bottom: r.bottom, height: r.height } : null;
      };
      const section = document.querySelector(
        '[data-testid="search-refine-question"]',
      );
      const parentPosition = section?.parentElement
        ? getComputedStyle(section.parentElement).position
        : '';
      return {
        header: rect(document.querySelector('header')),
        bar: rect(document.querySelector('[data-testid="search-sticky-bar"]')),
        question: rect(section),
        pinned: ['fixed', 'sticky'].includes(parentPosition),
        scrollY: window.scrollY,
      };
    });

  const initialHeaderHeight = (await readBoxes()).header?.height ?? 0;
  expect(initialHeaderHeight).toBeGreaterThan(0);
  const reads: Awaited<ReturnType<typeof readBoxes>>[] = [];
  for (let step = 0; step < 12; step++) {
    await page.mouse.wheel(0, 250);
    let previousScrollY = -1;
    await expect
      .poll(
        async () => {
          const read = await readBoxes();
          const settled = read.scrollY === previousScrollY;
          previousScrollY = read.scrollY;
          if (settled) reads.push(read);
          return settled;
        },
        { timeout: SEARCH_NAV_TIMEOUT_MS },
      )
      .toBe(true);
  }
  const pinnedReads = reads.filter((read) => read.pinned && read.question);
  expect(
    pinnedReads.length,
    'the question never pinned while scrolling',
  ).toBeGreaterThan(0);
  return { initialHeaderHeight, pinnedReads };
}

test.describe('v2 sticky question at 390px', () => {
  test.use({ viewport: { width: 390, height: PHONE_VIEWPORT_HEIGHT } });

  test('(a) the search bar stops at the header bottom and the question at the bar bottom while the question pins', async ({
    page,
  }) => {
    const { pinnedReads } = await scrollPinnedQuestion(page);
    for (const { bar, question } of pinnedReads) {
      expect(bar).not.toBeNull();
      expect(question!.top).toBeGreaterThanOrEqual(bar!.bottom - 1);
      expect(question!.bottom).toBeLessThanOrEqual(PHONE_VIEWPORT_HEIGHT);
    }
  });

  test('(b) the site header shrinks and stays while the question pins', async ({
    page,
  }) => {
    const { initialHeaderHeight, pinnedReads } =
      await scrollPinnedQuestion(page);
    const headerStays = pinnedReads.every(
      ({ header }) =>
        header !== null &&
        header.bottom > 0 &&
        header.height <= initialHeaderHeight,
    );

    await expectKnownProductFault(
      () => expect(headerStays, 'the header stays').toBe(true),
      'known-failures-1218 #3: the phone header scrolls away when the question pins (d2612-b8b4)',
      /the header stays/,
    );
  });
});

const DEEP_RESULT_NUMBER = 30;
const PLACE = 'location=Seattle&coords=-122.3321,47.6062';
const SHARED_KEYS =
  /^((query|needs|need_tab|sort|distance|coords|region)$|filters(\[|$))/;

const visibleResults = (page: Page) =>
  page.getByTestId('resource-link').filter({ visible: true });
const visibleQuestion = (page: Page) =>
  page.getByTestId('search-refine-question').filter({ visible: true });

function sharedParams(url: string) {
  return [...new URL(url).searchParams]
    .filter(([key]) => SHARED_KEYS.test(key))
    .map(([key, value]) => `${key}=${value}`)
    .sort();
}

async function openResults(page: Page, params: string) {
  await page.goto(searchResultsUrl(params));
  await expect(visibleResults(page).first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await waitForSearchResultsSettled(page);
}

async function expectParams(page: Page, expected: string[]) {
  await expect
    .poll(() => sharedParams(page.url()), { timeout: SEARCH_NAV_TIMEOUT_MS })
    .toEqual(expected);
}

async function paramsAfter(page: Page, action: () => Promise<void>) {
  const before = sharedParams(page.url()).join('&');
  await action();
  await expect
    .poll(() => sharedParams(page.url()).join('&'), {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    })
    .not.toBe(before);
  await waitForSearchResultsSettled(page);
  return sharedParams(page.url());
}

async function tickFirstFilter(page: Page) {
  await page.getByTestId('toolbar-filter').click();
  await openFilterGroups(page);
  await page.locator('button[role=checkbox]:visible').first().click();
}

async function closeFilters(page: Page) {
  await page.keyboard.press('Escape');
  await expect(page.locator('button[role=checkbox]:visible')).toHaveCount(0);
}

async function changePlace(page: Page, place: string) {
  const toggle = page.getByTestId('results-view-toggle');
  const onPhone = (page.viewportSize()?.width ?? 0) < PHONE_MAX_WIDTH_PX;
  if (onPhone) {
    await expect(toggle).toBeVisible();
    await toggle.getByRole('button', { name: 'Map' }).click();
  }
  const field = page.getByTestId('location-field').locator('input');
  const option = page
    .getByTestId('autocomplete-option')
    .filter({ hasText: place })
    .first();
  await expect(async () => {
    if (!(await field.isVisible())) {
      await page.getByRole('button', { name: /change location/i }).click();
    }
    await field.fill('', { timeout: AUTOCOMPLETE_TIMEOUT_MS });
    await field.pressSequentially(place);
    await option.click({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  await expect(page).toHaveURL(new RegExp(`location=${place}`), {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  if (onPhone) await toggle.getByRole('button', { name: 'List' }).click();
}

async function expectNothingPopsUp(page: Page) {
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('landing-popup')).toHaveCount(0);
  await expect(page.getByTestId('search-inline-input')).not.toBeFocused();
}

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
]) {
  test.describe(`v2 back at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('Back from a result far down returns to the same card', async ({
      page,
    }) => {
      await openResults(page, `query=food&needs=N-FOD-01&${PLACE}`);
      const results = visibleResults(page);
      await expect(async () => {
        await results.last().scrollIntoViewIfNeeded();
        await page.mouse.wheel(0, 2000);
        expect(await results.count()).toBeGreaterThanOrEqual(
          DEEP_RESULT_NUMBER,
        );
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });

      const card = results.nth(DEEP_RESULT_NUMBER - 1);
      const title = await card.innerText();
      await card.scrollIntoViewIfNeeded();
      const kept = sharedParams(page.url());

      await card.click();
      await expect(page).toHaveURL(/\/search\/[^?]+/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await page.goBack();

      await expectParams(page, kept);
      const same = results.filter({ hasText: title }).first();
      await expect(same).toBeInViewport({
        ratio: 0.5,
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await page.waitForTimeout(STAYS_STILL_MS);
      await expect(same).toBeInViewport({ ratio: 0.5, timeout: 1 });
    });

    test('Back and Forward move one change at a time', async ({ page }) => {
      await openResults(page, `query=food&${PLACE}`);
      const question = visibleQuestion(page).first();
      const questionId = await question.getAttribute('data-question');
      const start = sharedParams(page.url());

      const answered = await paramsAfter(page, async () => {
        await question.locator('[role=group] button').first().click();
        await question.getByRole('button', { name: /^continue$/i }).click();
      });
      const filtered = await paramsAfter(page, () => tickFirstFilter(page));
      await closeFilters(page);
      await paramsAfter(page, () => changePlace(page, 'Tacoma'));

      for (const expected of [filtered, answered, start]) {
        await page.goBack();
        await expectParams(page, expected);
        await expectNothingPopsUp(page);
      }
      await expect(
        page.locator(`[data-question="${questionId}"]`).filter({
          visible: true,
        }),
      ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(
        question.getByRole('button', { pressed: true }),
        'the question is unanswered again',
      ).toHaveCount(0);

      await page.goForward();
      await expectParams(page, answered);
      await expectNothingPopsUp(page);
    });
  });
}

test.describe('v2 share and bad links at 1280px', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('a shared link keeps the answer, filter, place and sort', async ({
    page,
    browser,
  }) => {
    await openResults(
      page,
      `query=food+and+rent&needs=N-FOD-01,N-HOU-02&sort=distance&distance=10&${PLACE}`,
    );
    await paramsAfter(page, () => tickFirstFilter(page));
    await closeFilters(page);
    const kept = await paramsAfter(page, () => chooseView(page, 'Food'));
    await expect(visibleResults(page).first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    const titles = (await visibleResults(page).allInnerTexts()).slice(0, 3);

    const shortUrl = await openShareDialogAndGetShortUrl(page);
    const context = await newBypassContext(browser, {
      viewport: page.viewportSize(),
    });
    const other = await openShortUrlInNewPage(context, shortUrl);
    await expectParams(other, kept);
    await expect
      .poll(
        async () => (await visibleResults(other).allInnerTexts()).slice(0, 3),
        { timeout: SEARCH_NAV_TIMEOUT_MS },
      )
      .toEqual(titles);
    await context.close();

    await page.keyboard.press('Escape');
    await expectWalkStateKept(page);
  });

  async function expectLinkLoads(
    page: Page,
    params: string,
    outcome: 'results' | 'results or no-results card',
  ) {
    const response = await page.goto(searchResultsUrl(params));
    expect(response?.status()).toBe(200);
    const results = visibleResults(page).first();
    await expect(
      outcome === 'results'
        ? results
        : results.or(page.getByTestId('no-results-card')),
    ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(page.getByTestId('v2-search-error')).toHaveCount(0);
  }

  test('a link with a bad page, radius, answer, sort or view still loads', async ({
    page,
  }) => {
    await expectLinkLoads(
      page,
      `query=food&page=-3&distance=abc&needs=NOPE&sort=zzz&need_tab=zzz&${PLACE}`,
      'results',
    );
  });

  test('a link with a bad place still loads', async ({ page }) => {
    await expectLinkLoads(
      page,
      'query=food&location=Nowhere&coords=999,999',
      'results or no-results card',
    );
  });

  test('a link with a bad place and a bad answer still loads', async ({
    page,
  }) => {
    await expectLinkLoads(
      page,
      'query=food&location=Nowhere&coords=999,999&needs=NOPE',
      'results or no-results card',
    );
  });
});
