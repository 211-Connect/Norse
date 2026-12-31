import type { Page } from '@playwright/test';

import {
  applyTestLocationOnSearchPage,
  expect,
  expectKnownProductFault,
  expectNextResultsOffered,
  expectPageUrl,
  getResultTitles,
  getResultTotalNumber,
  getResultTotalText,
  closeFilters,
  countFilterCheckboxes,
  getSelectedFilterIds,
  getTopicSearchPaths,
  goHome,
  hasSecondResultsPage,
  requireSecondResultsPage,
  isV2SearchEnabled,
  loadNextResults,
  isSearchResourceDetailUrl,
  isSearchResultsListUrl,
  markFirstNEnabledFilters,
  openTopicSearch,
  performSearch,
  switchLanguage,
  waitForFilterPanelInteractive,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import {
  getCurrentTenant,
  hasFacetsForCurrentTenant,
} from './fixtures/tenants';
import { UI_SHELL_TIMEOUT_MS } from './timeouts';
import { baseURL } from '../playwright.config';

test.describe('Language Persistence And Results Button', () => {
  test.beforeEach(async ({ page }) => {
    await goHome(page);
  });

  // A person who filters results and switches language wants the same filters
  // and the same count.
  test('same selected filters and result count persist across EN <-> ES', async ({
    page,
  }) => {
    test.skip(
      !hasFacetsForCurrentTenant(),
      'This tenant/environment has no search facets/filters (see e2e/fixtures/tenants.ts)',
    );

    await searchWithFacets(page);
    await waitForFilterPanelInteractive(page);
    await closeFilters(page);
    await applyTestLocationOnSearchPage(page, getCurrentTenant().testLocation);

    // Wait for page to fully stabilize after location application
    await waitForSearchResultsSettled(page);

    if (!isV2SearchEnabled()) await openTopicThatKeepsTwoFilters(page);

    const availableFilters = await countFilterCheckboxes(page);
    test.skip(
      availableFilters < 2,
      'No sufficient topic facet checkboxes available on this environment.',
    );

    const r0 = await getResultTotalNumber(page);
    expect(r0).toBeGreaterThan(0);

    await markFirstNEnabledFilters(page, 3);

    // Wait for results to update after filter changes
    await waitForSearchResultsSettled(page);

    const r2 = await getResultTotalNumber(page);
    expect(r2).toBeLessThanOrEqual(r0);

    const r2TitlesEnglish = await getResultTitles(page);
    expect(r2TitlesEnglish.length).toBeGreaterThan(0);

    const selectedInEnglish = await getSelectedFilterIds(page);
    const filtersInEnglish = selectedFilterParams(page);
    if (isV2SearchEnabled()) {
      expect(
        filtersInEnglish.length,
        'the URL carries the selected filters',
      ).toBeGreaterThan(0);
    }
    test.skip(
      selectedInEnglish.length < 2,
      'Need at least two selected filters for persistence checks in this environment.',
    );
    await closeFilters(page);
    const resultTotalTextEn = await getResultTotalText(page);
    await expectTotalTextInLocale(resultTotalTextEn, 'en');

    await switchLanguage(page, 'es');

    // Wait for language switch and results to stabilize
    await waitForSearchResultsSettled(page);

    const r2InSpanish = await getResultTotalNumber(page);
    expect(r2InSpanish).toBe(r2);

    const selectedInSpanish = await getSelectedFilterIds(page);
    const filtersInSpanish = selectedFilterParams(page);
    await closeFilters(page);
    if (isV2SearchEnabled()) {
      expect(filtersInSpanish).toEqual(filtersInEnglish);
    } else {
      expect(selectedInSpanish).toEqual(selectedInEnglish);
    }

    const resultTotalTextEs = await getResultTotalText(page);
    await expectTotalTextInLocale(resultTotalTextEs, 'es');

    const r2TitlesSpanish = await getResultTitles(page);
    expect(r2TitlesSpanish.length).toBeGreaterThan(0);

    await switchLanguage(page, 'en');

    // Wait for language switch back to English and results to stabilize
    await waitForSearchResultsSettled(page);

    const r2BackInEnglish = await getResultTotalNumber(page);
    expect(r2BackInEnglish).toBe(r2);

    const selectedBackInEnglish = await getSelectedFilterIds(page);
    const filtersBackInEnglish = selectedFilterParams(page);
    await closeFilters(page);
    if (isV2SearchEnabled()) {
      expect(filtersBackInEnglish).toEqual(filtersInEnglish);
    } else {
      expect(selectedBackInEnglish).toEqual(selectedInEnglish);
    }

    const resultTotalTextEnAgain = await getResultTotalText(page);
    await expectTotalTextInLocale(resultTotalTextEnAgain, 'en');

    const r2TitlesEnglishAgain = await getResultTitles(page);
    expect(r2TitlesEnglishAgain.length).toBeGreaterThan(0);
  });

  // Regression: switching ES -> EN on a search page, then clicking a filter,
  // landed back on `/es/search`. An unprefixed path takes its language from the
  // NEXT_LOCALE cookie, and the proxy let background requests write it: while
  // the switch was in flight the still-mounted Spanish page prefetched its
  // `/es…` links, which reset the cookie to `es`, so the filter's `/search?…`
  // push was redirected to Spanish.
  test('clicking a filter after switching EN -> ES -> EN stays in English', async ({
    page,
    context,
  }) => {
    test.skip(
      !hasFacetsForCurrentTenant(),
      'This tenant/environment has no search facets/filters (see e2e/fixtures/tenants.ts)',
    );

    // Search on the host under test. (Home-page topic links can be absolute
    // CMS hrefs to another host, e.g. production, so they are not followed.)
    const origin = new URL(page.url()).origin;
    await searchWithFacets(page);
    expect(new URL(page.url()).origin).toBe(origin);

    await switchLanguage(page, 'es');
    await waitForSearchResultsSettled(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');

    await switchLanguage(page, 'en');
    await waitForSearchResultsSettled(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    await waitForFilterPanelInteractive(page);

    const searchBeforeFilter = new URL(page.url()).search;
    await markFirstNEnabledFilters(page, 1);
    // The filter is applied once the URL's query changes; the path it lands on
    // (with or without `/es`) is final at that point.
    await expectPageUrl(
      page,
      (url) => isSearchResultsListUrl(url) && url.search !== searchBeforeFilter,
    );
    await waitForSearchResultsSettled(page);

    expect(countLocaleSegments(new URL(page.url()), 'es')).toBe(0);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expectTotalTextInLocale(await getResultTotalText(page), 'en');

    const localeCookie = (await context.cookies()).find(
      (cookie) => cookie.name === 'NEXT_LOCALE',
    );
    expect(localeCookie?.value).toBe('en');
  });

  test('resource page back button is Results and returns to list EN', async ({
    page,
  }) => {
    await openTopicSearch(page);

    const firstResult = page
      .locator('#search-container')
      .getByTestId('resource-link')
      .first();
    await expect(firstResult).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });

    // Resource detail path is /search/{uuid} (not /search? which is the list). Race
    // the URL wait with the click so the client navigation is not missed.
    await Promise.all([
      expectPageUrl(page, isSearchResourceDetailUrl),
      firstResult.click(),
    ]);

    const resultsButton = page.getByRole('link', { name: /^Results$/i });
    await expect(resultsButton).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
    await resultsButton.click();
    await expectPageUrl(page, isSearchResultsListUrl);
    await expect(page.locator('#search-container')).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
  });

  test('resource page back button is Results and returns to list ES', async ({
    page,
  }) => {
    await switchLanguage(page, 'es');

    await performSearch(page, {
      query: 'comida',
      query_label: 'comida',
      query_type: 'text',
    });

    const firstResult = page
      .locator('#search-container')
      .getByTestId('resource-link')
      .first();
    await expect(firstResult).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });

    await Promise.all([
      expectPageUrl(page, isSearchResourceDetailUrl),
      firstResult.click(),
    ]);

    const resultsButton = page.getByRole('link', { name: /^Resultados$/i });
    await expect(resultsButton).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
    await resultsButton.click();
    await expectPageUrl(page, isSearchResultsListUrl);
    await expect(page.locator('#search-container')).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
  });
});

/** Number of path segments equal to `locale` (base-path agnostic). */
function selectedFilterParams(page: Page): string[] {
  return [...new URL(page.url()).searchParams.entries()]
    .filter(([key]) => key.startsWith('filters['))
    .map(([key, value]) => `${key}=${value}`)
    .sort();
}

async function searchWithFacets(page: Page) {
  const { taxonomy, broadQuery } = getCurrentTenant();
  await performSearch(
    page,
    isV2SearchEnabled()
      ? { query: broadQuery, query_label: broadQuery, query_type: 'text' }
      : {
          query: taxonomy.code,
          query_label: taxonomy.label,
          query_type: 'taxonomy',
        },
  );
  await waitForSearchResultsSettled(page);
}

const TOPICS_TO_TRY = 8;

async function keepsTwoFilters(page: Page): Promise<boolean> {
  const offered = await page
    .locator('#filter-panel [role="checkbox"]')
    .nth(1)
    .waitFor({ state: 'visible', timeout: UI_SHELL_TIMEOUT_MS })
    .then(
      () => true,
      () => false,
    );
  if (!offered) return false;
  const unfiltered = page.url();
  await markFirstNEnabledFilters(page, 3);
  await waitForSearchResultsSettled(page);
  const kept = (await getSelectedFilterIds(page)).length >= 2;
  await page.goto(unfiltered);
  await waitForSearchResultsSettled(page);
  return kept;
}

async function openTopicThatKeepsTwoFilters(page: Page) {
  if (await keepsTwoFilters(page)) return;
  await goHome(page);
  const home = page.url();
  const paths = await getTopicSearchPaths(page);
  for (const path of paths.slice(0, TOPICS_TO_TRY)) {
    await page.goto(new URL(path, home).toString());
    await waitForSearchResultsSettled(page);
    if (await keepsTwoFilters(page)) return;
  }
}

async function expectTotalTextInLocale(text: string, locale: 'en' | 'es') {
  if (!isV2SearchEnabled()) {
    expect(text.toLowerCase()).toContain({ en: 'of', es: 'de' }[locale]);
    return;
  }
  const word = { en: /results/i, es: /resultados/i }[locale];
  expect(text, `result total in ${locale}`).toMatch(word);
}

function countLocaleSegments(url: URL, locale: string): number {
  return url.pathname.split('/').filter((segment) => segment === locale).length;
}

test.describe('Localized Search Pagination', () => {
  test.beforeEach(async ({ page }) => {
    await goHome(page);
  });

  // Regression: pagination hrefs were built from `usePathname()` (already
  // locale-prefixed) and then prefixed again by `LocalizedLink`, producing
  // `/es/es/search?...&page=2`.
  test('pagination links keep a single locale segment in ES', async ({
    page,
  }) => {
    const { broadQuery } = getCurrentTenant();

    await switchLanguage(page, 'es');
    await performSearch(page, {
      query: broadQuery,
      query_label: broadQuery,
      query_type: 'text',
    });
    await waitForSearchResultsSettled(page);

    const total = await getResultTotalNumber(page);
    requireSecondResultsPage(await hasSecondResultsPage(page, total), total);

    expect(countLocaleSegments(new URL(page.url()), 'es')).toBe(1);
    await expectNextResultsOffered(page);

    if (!isV2SearchEnabled()) {
      const hrefs = await page
        .getByTestId('pagination')
        .locator('a[href]')
        .evaluateAll((links) =>
          links.map((link) => (link as HTMLAnchorElement).href),
        );
      expect(hrefs.length).toBeGreaterThan(0);
      for (const href of hrefs) {
        const url = new URL(href);
        expect(isSearchResultsListUrl(url), href).toBe(true);
        expect(countLocaleSegments(url, 'es'), href).toBe(1);
      }
    }

    await loadNextResults(page);
    expect(isSearchResultsListUrl(new URL(page.url())), page.url()).toBe(true);
    expect(countLocaleSegments(new URL(page.url()), 'es'), page.url()).toBe(1);
    await waitForSearchResultsSettled(page);

    expect(await getResultTotalNumber(page)).toBe(total);
  });
});

// Google still crawls `/es/es/search?…` URLs left by the pagination bug above.
// The proxy answers them with a 301 to the single-prefix URL
// (docs/locale-routing.md). The unit test calls `proxy()` directly; this one
// goes through the deployed app, so it also covers the proxy matcher, the
// custom base path (MBOA) and the CDN in front of it.
//
// On tenants with trailing slashes (MBOA) Next's own 308 that adds the slash
// runs before the proxy, so the chain is 308 → 301. The test follows the 308
// and stops at our 301: what the single-prefix URL does next (e.g. the search
// intent redirect on AI-classification tenants) is not this rule's business.
test.describe('Repeated Locale Redirect', () => {
  test('a doubled locale prefix gets a 301 to the single-prefix URL', async ({
    page,
  }) => {
    const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
    const search = '?query=food&query_label=food&query_type=text&page=2';
    const from = new URL(`es/es/search${search}`, base);
    const to = new URL(`es/search${search}`, base);
    const withoutTrailingSlash = (url: URL) =>
      `${url.origin}${url.pathname.replace(/\/$/, '')}${url.search}`;

    let current = from;
    let response = await page.request.get(current.href, { maxRedirects: 0 });
    // At most one trailing-slash 308 before the proxy sees the request.
    if (response.status() === 308) {
      const location = response.headers()['location'];
      expect(location, 'Location header on the 308').toBeTruthy();
      current = new URL(location, current);
      expect(
        withoutTrailingSlash(current),
        'the 308 only adds a trailing slash',
      ).toBe(withoutTrailingSlash(from));
      response = await page.request.get(current.href, { maxRedirects: 0 });
    }

    expect(response.status()).toBe(301);
    const location = response.headers()['location'];
    expect(location, 'Location header').toBeTruthy();
    expect(withoutTrailingSlash(new URL(location, current))).toBe(
      withoutTrailingSlash(to),
    );
  });
});

test.describe('Safe Exit', () => {
  const reachableExit = (page: Page) =>
    page.locator('[data-quick-exit]').filter({ visible: true }).first();
  const widths = [390, 834, 1280];
  const results = '/search?query=food&query_type=text';

  test.beforeEach(async ({ page }) => {
    await goHome(page);
    test.skip(
      (await page.locator('[data-quick-exit]').count()) === 0,
      'This tenant has no Safe Exit',
    );
  });

  // A person who reads Spanish needs the way out as much as one who reads English.
  for (const width of widths) {
    test(`the Spanish page keeps Safe Exit at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`${baseURL}/es${results}`);
      await waitForSearchResultsSettled(page);

      await reachableExit(page).click({ trial: true });
    });
  }

  // The open filter list must not cover the way out.
  for (const width of widths) {
    test(`Safe Exit stays usable above the open filters at ${width}`, async ({
      page,
    }) => {
      test.skip(!isV2SearchEnabled(), 'The floating button is a v2 control');
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`${baseURL}${results}`);
      await waitForSearchResultsSettled(page);
      await page
        .getByTestId('toolbar-filter')
        .filter({ visible: true })
        .click();
      await expect(page.getByRole('dialog')).toBeVisible();

      await reachableExit(page).click({ trial: true });
    });
  }
});
