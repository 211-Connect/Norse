import type { Browser, Page, TestInfo } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  getCurrentTenant,
  getCurrentTenantEnv,
  getCurrentTenantKey,
  getDirectResourceIdForCurrentTenant,
  getRequiredAiScenarioQueries,
  hasFacetsForCurrentTenant,
  isAiSearchEnabledForCurrentTenant,
} from './fixtures/tenants';
import { hasTestCredentials } from './env';
import {
  AnalyticsRecorder,
  applyTestLocationOnSearchPage,
  type CapturedBrowserEvent,
  deleteFavoriteList,
  expect,
  endSession,
  favoriteListCardByExactName,
  expectBrowserEventsStored,
  expectPageUrl,
  expectResourceFetchStored,
  expectSearchesStored,
  expectVisitLinksStored,
  getResultIds,
  getSessionId,
  getStoredSearchRows,
  isAnalyticsDbOff,
  skipDbChecksWhenOff,
  getFavoritesDialogListActionButton,
  goHome,
  goToFavorites,
  isSearchResourceDetailUrl,
  isSearchResultsListUrl,
  isV2SearchEnabled,
  isV2SearchLive,
  keepNextClickOnPage,
  loginViaKeycloak,
  markFirstNEnabledFilters,
  newBypassContext,
  openFavoritesDialogForList,
  openSearchDialog,
  openShareDialogAndGetShortUrl,
  performSearch,
  submitSearchDialog,
  switchLanguage,
  test,
  waitForPageStabilized,
  waitForSearchResultsSettled,
  type StoredSearchRow,
} from './helpers';
import {
  ASYNC_UI_TIMEOUT_MS,
  BROWSER_EVENT_AT_ONCE_TIMEOUT_MS,
  NO_BROWSER_EVENT_WAIT_MS,
  OPTIONAL_CONTROL_TIMEOUT_MS,
  PAGE_LOAD_TIMEOUT_MS,
  SEARCH_NAV_TIMEOUT_MS,
  STORED_EVENT_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
} from './timeouts';

/**
 * Analytics V2: user flows whose events are checked against Norse-API.
 *
 * Server events (search, resource_fetch) are recorded by Norse-API, out of the
 * browser's sight, so the tests read them from the analytics DB by
 * `sessionId`: the `search` rows in S01-S05, S10-S14 and S16-S23, S33, and the
 * `resource_fetch` rows in S07, S08, S09, S12 and S15. To look into a failure,
 * every test also writes what it did (steps, times, result ids on screen, the
 * clicked card and its rank, the `session-id` cookie) to
 * `test-results/analytics-v2/<scenario>.json`.
 *
 * Browser events (S07, S11, S15, S24-S31: resource_viewed, clicks, favourites,
 * language, safe exit, SMS, home callouts, visit_link) are checked twice: as
 * the page posts them to `/api/analytics/interactions` (`rec.browser`), and as
 * the analytics DB stores them, matched by `eventId`. Clicks that would leave
 * the page (`tel:`, `mailto:`, other sites, new tabs) are kept on it
 * (`keepNextClickOnPage`): the event is sent all the same.
 *
 * On demand only (`E2E_ANALYTICS=1`): it needs Norse (with
 * `ANALYTICS_V2_BROWSER_EVENTS=true`), Norse-API (with
 * `ANALYTICS_VISITOR_HMAC_KEY`, for S31), the analytics writer and its DB in
 * Docker running locally, so it skips in the CI matrix.
 *
 * The flows are v1 searches. The local WA directory has v2 search off, as on
 * production, while the fixture's `dev` entry has it on, so pick `prod`: the
 * helpers then use the v1 selectors. `E2E_BASE_URL` still points at localhost.
 *
 *   E2E_ANALYTICS=1 E2E_TENANT_KEY=WA E2E_TENANT_ENV=prod \
 *     E2E_BASE_URL=http://localhost:3000 npm run test:e2e:analytics-v2
 *
 * On a deployed site whose DB is out of reach, add `E2E_ANALYTICS_DB=off`: the
 * flows then end as skipped, and their records are compared with the DB by
 * hand. Another host than localhost runs only when `E2E_BASE_URL` names it.
 */

const tenant = getCurrentTenant();

/**
 * Places for the county FIPS checks (ISS-3164), reverse-geocoded by OpenCage.
 * Oakland gives Alameda County, 06001; San Francisco, a city that is also a
 * county, gives neither a county name nor a county FIPS. Outside the tenant's
 * area on purpose: the place fields don't depend on the tenant.
 */
const OAKLAND = { latitude: 37.8044, longitude: -122.2712 };
const SAN_FRANCISCO = { latitude: 37.7749, longitude: -122.4194 };

function isLocalUrl(url: string): boolean {
  return ['localhost', '127.0.0.1'].includes(new URL(url).hostname);
}

/**
 * The search of S33. No other flow may use it: a third visitor's search in
 * flight would be joined instead of the other visitor's.
 */
const TWO_VISITORS_QUERY = 'diapers';
/** How often S33 tries again when the two searches did not overlap. */
const TWO_VISITORS_ATTEMPTS = 3;

test.describe('Analytics V2 events', () => {
  test.skip(
    process.env.E2E_ANALYTICS !== '1',
    'Analytics V2 flows run on demand only (E2E_ANALYTICS=1, local Norse, Norse-API and analytics writer)',
  );

  test.beforeAll(() => {
    // `E2E_TENANT_ENV=prod` alone would run the flows on the live site and
    // record made-up visits there: another host than this machine must be named.
    expect(
      process.env.E2E_BASE_URL || isLocalUrl(baseURL),
      `Refusing to run on ${baseURL}: set E2E_BASE_URL to the site to test, e.g. http://localhost:3000`,
    ).toBeTruthy();
    expect(
      isV2SearchEnabled(),
      `version2Enabled of ${getCurrentTenantKey()} (${getCurrentTenantEnv()}) differs from the local site (enableV2Api is ${isV2SearchLive()}): set E2E_TENANT_ENV to match`,
    ).toBe(isV2SearchLive());
  });

  /**
   * Runs `body` with a recorder for `scenario` and always saves its record.
   * Every flow has DB checks, so with the DB off a flow ends as skipped.
   */
  async function recorded<T>(
    page: Page,
    testInfo: TestInfo,
    scenario: string,
    body: (rec: AnalyticsRecorder) => Promise<T>,
  ): Promise<T> {
    const rec = new AnalyticsRecorder(
      page,
      testInfo,
      scenario,
      getCurrentTenantKey(),
    );
    try {
      await rec.start();
      const value = await body(rec);
      skipDbChecksWhenOff();
      return value;
    } finally {
      await rec.save();
    }
  }

  /** Home → text search for the tenant's broad query → add the test location. */
  async function searchWithLocation(page: Page, rec: AnalyticsRecorder) {
    await goHome(page);
    await rec.step(
      'search',
      'search: servedFrom norse_api, page 1, results = resultIds, no parentRequestId',
      async () => {
        await performSearch(page, {
          query: tenant.broadQuery,
          query_label: tenant.broadQuery,
          query_type: 'text',
        });
        await waitForSearchResultsSettled(page);
      },
      { results: true },
    );
    await rec.step(
      'add_location',
      'search: place set (mode radius or region), results = resultIds; a new search from the dialog, so no refinementType',
      () => applyTestLocationOnSearchPage(page, tenant.testLocation),
      { results: true },
    );
  }

  /** The place columns of a stored search. */
  function placeOf(row: StoredSearchRow): StoredSearchRow {
    return Object.fromEntries(
      Object.entries(row).filter(([name]) => name.startsWith('place_')),
    );
  }

  /**
   * `next` came from `parent` by paging or a refinement: it names its parent
   * and the kind of step, and searches the same words in the same language and
   * place (only a distance change gives another distance).
   */
  function expectFollows(
    next: StoredSearchRow,
    parent: StoredSearchRow,
    refinementType: 'next_page' | 'filter_changed' | 'widened_distance',
  ) {
    expect(next).toMatchObject({
      parent_request_id: parent.search_id,
      refinement_type: refinementType,
      query: parent.query,
      query_type: parent.query_type,
      locale: parent.locale,
      ...placeOf(parent),
      ...(refinementType === 'widened_distance' && {
        place_distance: next.place_distance,
      }),
    });
  }

  /** Clicks the result card at 1-based `rank` and waits for its resource page. */
  async function openResult(
    page: Page,
    rec: AnalyticsRecorder,
    wantedRank: number,
    entry: 'search_card' | 'topic_card' = 'search_card',
  ): Promise<{ serviceAtLocationId: string; rank: number }> {
    const ids = await getResultIds(page);
    expect(ids.length, 'No results to open').toBeGreaterThan(0);
    const rank = Math.min(wantedRank, ids.length);
    const serviceAtLocationId = ids[rank - 1];
    await rec.step(
      'open_result',
      `resource_fetch: outcome found, serviceAtLocationId = clicked, searchId = the search on screen, rank = clicked.rank, entry ${entry}`,
      async () => {
        await page
          .getByTestId('resource-link')
          .nth(rank - 1)
          .click();
        await expectPageUrl(page, isSearchResourceDetailUrl);
        expect(page.url()).toContain(serviceAtLocationId);
        await expect(page.getByTestId('favorite-btn').first()).toBeVisible({
          timeout: UI_SHELL_TIMEOUT_MS,
        });
      },
      { clicked: () => ({ serviceAtLocationId, rank }) },
    );
    return { serviceAtLocationId, rank };
  }

  /** The `session-id` cookie: every stored event of the scenario carries it. */
  async function sessionOf(page: Page): Promise<string> {
    const sessionId = await getSessionId(page);
    expect(sessionId, 'No session-id cookie').toBeTruthy();
    return sessionId as string;
  }

  /**
   * After `openResult`: the title click sent `resource_details_click` from the
   * card and the resource page `resource_viewed`, both with the search on
   * screen and the card's rank; both stored.
   */
  async function expectOpenedFromResults(
    page: Page,
    rec: AnalyticsRecorder,
    opened: { serviceAtLocationId: string; rank: number },
    searchId: string,
    entry: 'search_card' | 'topic_card',
  ) {
    const forOpened = (e: CapturedBrowserEvent) =>
      e.serviceAtLocationId === opened.serviceAtLocationId;
    const details = await rec.browser.one('resource_details_click', forOpened);
    expect(details).toMatchObject({
      placement: 'search_card',
      searchId,
      rank: opened.rank,
    });
    const viewed = await rec.browser.one('resource_viewed', forOpened);
    expect(viewed).toMatchObject({ entry, searchId, rank: opened.rank });
    await expectBrowserEventsStored(
      'resource_interaction_events',
      [details, viewed],
      await sessionOf(page),
    );
    await expectResourceFetchStored(await sessionOf(page), {
      outcome: 'found',
      service_at_location_id: opened.serviceAtLocationId,
      search_id: searchId,
      rank: opened.rank,
      entry,
    });
  }

  function resourceUrl(id: string) {
    const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
    return new URL(`en/search/${id}`, base).href;
  }

  /** The results page for `params`, as a deep link. */
  function searchPageUrl(params: Record<string, string>) {
    const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
    const url = new URL('en/search', base);
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
    return url.href;
  }

  test('S01 text search with a location', async ({ page }, testInfo) => {
    await recorded(page, testInfo, 'S01-search', async (rec) => {
      await searchWithLocation(page, rec);
      const [search, located] = await expectSearchesStored(
        await sessionOf(page),
        rec.shownResults(),
      );
      for (const row of [search, located]) {
        expect(row).toMatchObject({
          query: tenant.broadQuery,
          query_type: 'text',
          locale: 'en',
          parent_request_id: null,
          refinement_type: null,
        });
      }
      expect(search.place_mode).toBeNull();
      expect(located.place_mode).toMatch(/^(radius|region)$/);
    });
  });

  test("S02 a search in the visitor's own words", async ({
    page,
  }, testInfo) => {
    test.skip(
      !isAiSearchEnabledForCurrentTenant(),
      'AI search is not enabled for this tenant/environment',
    );
    const queries = getRequiredAiScenarioQueries();
    await recorded(page, testInfo, 'S02-ai-search', async (rec) => {
      await goHome(page);
      await rec.step(
        'ai_search',
        'search: query as typed, apiVersion v1, also when nothing was found (the v2 fields: ISS-3168)',
        async () => {
          await performSearch(page, {
            query: queries.direct,
            query_label: queries.direct,
            query_type: 'text',
          });
          await waitForSearchResultsSettled(page);
        },
        { results: true },
      );
      const [row] = await expectSearchesStored(
        await sessionOf(page),
        rec.shownResults(),
      );
      expect(row).toMatchObject({
        query: queries.direct,
        query_type: 'text',
        api_version: 'v1',
        parent_request_id: null,
        refinement_type: null,
      });
    });
  });

  test('S03 next page', async ({ page }, testInfo) => {
    await recorded(page, testInfo, 'S03-next-page', async (rec) => {
      await searchWithLocation(page, rec);
      const next = page.getByTestId('pagination-next');
      test.skip(
        !(await appears(next)),
        'One page of results only: no next page to open',
      );
      await rec.step(
        'next_page',
        'search: page 2, parentRequestId = add_location search, refinementType next_page',
        async () => {
          await next.click();
          await expectPageUrl(
            page,
            (u) => Number(u.searchParams.get('page') ?? '1') === 2,
          );
          await waitForSearchResultsSettled(page);
        },
        { results: true },
      );
      const [, located, second] = await expectSearchesStored(
        await sessionOf(page),
        rec.shownResults(),
        { pages: [1, 1, 2] },
      );
      expectFollows(second, located, 'next_page');
    });
  });

  test('S04 refine with a filter', async ({ page }, testInfo) => {
    test.skip(
      !hasFacetsForCurrentTenant(),
      'This tenant has no filter panel (see e2e/fixtures/tenants.ts)',
    );
    await recorded(page, testInfo, 'S04-refine', async (rec) => {
      await searchWithLocation(page, rec);
      test.skip(
        !(await appears(
          page.locator('#filter-panel [role="checkbox"]').first(),
        )),
        'No filters for these results',
      );
      await rec.step(
        'filter',
        'search: parentRequestId = add_location search, refinementType filter_changed, filters set',
        async () => {
          await markFirstNEnabledFilters(page, 1);
          await waitForSearchResultsSettled(page);
        },
        { results: true },
      );
      const [, located, filtered] = await expectSearchesStored(
        await sessionOf(page),
        rec.shownResults(),
      );
      expectFollows(filtered, located, 'filter_changed');
      expect(filtered.filters).toEqual(filtersInUrl(page.url()));
      expect(filtered.filters).not.toEqual([]);
    });
  });

  test('S05 widen the distance', async ({ page }, testInfo) => {
    await recorded(page, testInfo, 'S05-widen-distance', async (rec) => {
      await searchWithLocation(page, rec);
      const trigger = page.locator('#distance-select-trigger');
      test.skip(
        !(await appears(trigger)),
        'No distance select for this location',
      );
      const before = new URL(page.url()).searchParams.get('distance');
      await rec.step(
        'widen_distance',
        'search: parentRequestId = add_location search, refinementType widened_distance, place.distance = the new distance (null for any)',
        async () => {
          await trigger.click();
          const options = page.getByRole('option');
          await expect(options.first()).toBeVisible({
            timeout: UI_SHELL_TIMEOUT_MS,
          });
          // The last option is the widest radius (or "any distance").
          await options.last().click();
          await expect
            .poll(() => new URL(page.url()).searchParams.get('distance'), {
              timeout: SEARCH_NAV_TIMEOUT_MS,
            })
            .not.toBe(before);
          await waitForSearchResultsSettled(page);
        },
        { results: true },
      );
      const [, located, widened] = await expectSearchesStored(
        await sessionOf(page),
        rec.shownResults(),
      );
      expectFollows(widened, located, 'widened_distance');
      // "Any distance" of a point search is 0 in the URL, null in the event.
      const distance = new URL(page.url()).searchParams.get('distance');
      expect(widened.place_distance).toBe(Number(distance) || null);
    });
  });

  test('S07 open a result from the list', async ({ page }, testInfo) => {
    await recorded(page, testInfo, 'S07-open-result', async (rec) => {
      await searchWithLocation(page, rec);
      const searchId = await searchIdOnScreen(page, 2);
      const opened = await openResult(page, rec, 3);
      await expectOpenedFromResults(page, rec, opened, searchId, 'search_card');
    });
  });

  test('S15 open a result of a topic card search', async ({
    page,
  }, testInfo) => {
    await recorded(page, testInfo, 'S15-topic-card', async (rec) => {
      await goHome(page);
      // A home topic card (`CategoriesSection`) linking to a search on this
      // site: only these set the topic_card entry.
      const topicLink = page
        .locator('.categories')
        .locator('a[href^="/"][href*="/search"][href*="query="]')
        .first();
      test.skip(
        !(await appears(topicLink)),
        'This tenant has no home topic card linking to a search',
      );
      await rec.step(
        'topic_card',
        'search: servedFrom norse_api (or norse_cache), results = resultIds',
        async () => {
          await topicLink.click();
          await expectPageUrl(page, isSearchResultsListUrl);
          await waitForSearchResultsSettled(page);
        },
        { results: true },
      );
      const searchId = await searchIdOnScreen(page, 1);
      const opened = await openResult(page, rec, 2, 'topic_card');
      await expectOpenedFromResults(page, rec, opened, searchId, 'topic_card');
    });
  });

  test('S08 open a resource from a direct link', async ({ page }, testInfo) => {
    const id = getDirectResourceIdForCurrentTenant();
    test.skip(!id, 'This tenant has no directResourceId fixture');
    await recorded(page, testInfo, 'S08-direct-link', async (rec) => {
      await rec.step(
        'direct_link',
        'resource_fetch: outcome found, serviceAtLocationId = the id in url, searchId null, rank null, entry deep_link; resource_viewed entry direct, no searchId or rank',
        async () => {
          await page.goto(resourceUrl(id!), {
            timeout: PAGE_LOAD_TIMEOUT_MS,
            waitUntil: 'domcontentloaded',
          });
          await waitForPageStabilized(page);
          await expect(page.getByTestId('favorite-btn').first()).toBeVisible({
            timeout: UI_SHELL_TIMEOUT_MS,
          });
        },
      );
      const viewed = await rec.browser.one(
        'resource_viewed',
        (e) => e.serviceAtLocationId === id,
      );
      expect(viewed.entry).toBe('direct');
      expect(viewed.searchId).toBeUndefined();
      expect(viewed.rank).toBeUndefined();
      await expectBrowserEventsStored(
        'resource_interaction_events',
        [viewed],
        await sessionOf(page),
      );
      await expectResourceFetchStored(await sessionOf(page), {
        outcome: 'found',
        service_at_location_id: id!,
        search_id: null,
        rank: null,
        entry: 'deep_link',
      });
    });
  });

  test('S09 open a resource that does not exist', async ({
    page,
  }, testInfo) => {
    await recorded(page, testInfo, 'S09-not-found', async (rec) => {
      await rec.step(
        'missing_resource',
        'resource_fetch: outcome not_found, serviceAtLocationId = 00000000-0000-4000-8000-000000000000, entry deep_link',
        async () => {
          const response = await page.goto(
            resourceUrl('00000000-0000-4000-8000-000000000000'),
            { timeout: PAGE_LOAD_TIMEOUT_MS, waitUntil: 'domcontentloaded' },
          );
          expect(response?.status()).toBe(404);
          await waitForPageStabilized(page);
        },
      );
      await expectResourceFetchStored(await sessionOf(page), {
        outcome: 'not_found',
        service_at_location_id: '00000000-0000-4000-8000-000000000000',
        search_id: null,
        rank: null,
        entry: 'deep_link',
      });
    });
  });

  test('S10 back from a resource to the results', async ({
    page,
  }, testInfo) => {
    await recorded(page, testInfo, 'S10-back-to-results', async (rec) => {
      await searchWithLocation(page, rec);
      await openResult(page, rec, 1);
      await rec.step(
        'back',
        'no event: the browser shows the results it still has',
        async () => {
          await page.goBack();
          await waitForSearchResultsSettled(page);
        },
        { results: true },
      );
      const [search, located, back] = rec.shownResults();
      expect(back, 'Back shows other results').toEqual(located);
      // Exactly the two searches made before: going back is not a search.
      await expectSearchesStored(await sessionOf(page), [search, located]);
    });
  });

  test('S11 switch the language on the results page', async ({
    page,
  }, testInfo) => {
    await recorded(page, testInfo, 'S11-language', async (rec) => {
      await searchWithLocation(page, rec);
      await rec.step(
        'switch_language',
        'search: locale es (limitedLocale set if the tenant lacks it), same query and place; language_switch destinationLanguage es, locale en',
        async () => {
          await switchLanguage(page, 'es');
          await waitForSearchResultsSettled(page);
        },
        { results: true },
      );
      const switched = await rec.browser.one('language_switch');
      // Sent from the English page, before it changed language.
      expect(switched).toMatchObject({
        destinationLanguage: 'es',
        locale: 'en',
      });
      await expectBrowserEventsStored(
        'ui_events',
        [switched],
        await sessionOf(page),
      );
      const [, english, spanish] = await expectSearchesStored(
        await sessionOf(page),
        rec.shownResults(),
      );
      // A new search, not a refinement: the same words and place in Spanish.
      expect(english.locale).toBe('en');
      expect(spanish).toMatchObject({
        locale: 'es',
        query: english.query,
        query_type: english.query_type,
        parent_request_id: null,
        refinement_type: null,
        ...placeOf(english),
      });
    });
  });

  /**
   * A category (taxonomy) search, then the same URL again. Norse writes a
   * first-page taxonomy search with no location or a region to Redis
   * (`isCacheableSearch`), so the reload is served from its cache (ISS-3068).
   */
  async function taxonomySearchTwice(
    page: Page,
    rec: AnalyticsRecorder,
    withLocation: boolean,
  ) {
    await goHome(page);
    await rec.step(
      'taxonomy_search',
      'search: queryType taxonomy, query = the code; servedFrom norse_api, or norse_cache when an earlier run cached it',
      async () => {
        await performSearch(page, {
          query: tenant.taxonomy.code,
          query_label: tenant.taxonomy.label,
          query_type: 'taxonomy',
        });
        await waitForSearchResultsSettled(page);
      },
      { results: true },
    );
    if (withLocation) {
      await rec.step(
        'add_location',
        'search: place set; cached only when the location is a region (mode region)',
        () => applyTestLocationOnSearchPage(page, tenant.testLocation),
        { results: true },
      );
    }
    await rec.step(
      'same_search_again',
      'search: servedFrom norse_cache, resultsFromSearchId = the source search; query, queryType, locale, results, resultCount and place the same as the source row; no requestId, latencyMs or cacheHits',
      async () => {
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForSearchResultsSettled(page);
      },
      { results: true },
    );
    const rows = await expectSearchesStored(
      await sessionOf(page),
      rec.shownResults(),
    );
    // The fixture's code may be a parent (LV-1600) of the one the page searches (LV-1600.1900).
    const code = new URL(page.url()).searchParams.get('query');
    expect(code).toContain(tenant.taxonomy.code);
    const label = new URL(page.url()).searchParams.get('query_label');
    expect(label).toBeTruthy();
    for (const row of rows) {
      expect(row).toMatchObject({
        query: code,
        query_type: 'taxonomy',
        query_label: label,
      });
    }
    const [first, again] = rows.slice(-2);
    if (withLocation) expect(first.place_mode).toBeTruthy();
    else rows.forEach((row) => expect(row.place_mode).toBeNull());
    return { first, again };
  }

  /** `again` came from Norse's cache and describes the same answer as `first`. */
  function expectServedFromCache(
    first: StoredSearchRow,
    again: StoredSearchRow,
  ) {
    expect(again.served_from).toBe('norse_cache');
    // `first` may itself come from an earlier run's cache entry: both then name the same source.
    expect(again.results_from_search_id).toBe(
      first.served_from === 'norse_cache'
        ? first.results_from_search_id
        : first.search_id,
    );
    for (const column of [
      'query',
      'query_type',
      'locale',
      'results',
      'result_count',
      'result_limit',
      ...Object.keys(first).filter((name) => name.startsWith('place_')),
    ]) {
      expect(again[column], column).toEqual(first[column]);
    }
    expect(again).toMatchObject({ request_id: null, latency_ms: null });
  }

  test('S13 the same category search twice (Norse cache)', async ({
    page,
  }, testInfo) => {
    await recorded(page, testInfo, 'S13-cache-taxonomy', async (rec) => {
      const { first, again } = await taxonomySearchTwice(page, rec, false);
      expectServedFromCache(first, again);
    });
  });

  test('S14 the same category search with a location twice (Norse cache, place)', async ({
    page,
  }, testInfo) => {
    await recorded(page, testInfo, 'S14-cache-taxonomy-place', async (rec) => {
      const { first, again } = await taxonomySearchTwice(page, rec, true);
      expectServedFromCache(first, again);
    });
  });

  /**
   * Two visitors (two contexts, so two sessions) submit the same text search
   * at the same moment. Returns the stored `search` row of each, already
   * checked against the cards on that visitor's screen.
   */
  async function sameSearchByTwoVisitors(
    browser: Browser,
    testInfo: TestInfo,
    attempt: number,
  ): Promise<[StoredSearchRow, StoredSearchRow]> {
    const contexts = [
      await newBypassContext(browser),
      await newBypassContext(browser),
    ];
    try {
      const [a, b] = await Promise.all(contexts.map((c) => c.newPage()));
      const scenario = `S33-two-visitors-${attempt}`;
      return await recorded(a, testInfo, `${scenario}a`, (recA) =>
        recorded(b, testInfo, `${scenario}b`, async (recB) => {
          const visitors = [
            { page: a, rec: recA },
            { page: b, rec: recB },
          ];
          // Everything up to the submit comes first, so that only the two
          // clicks have to happen together.
          for (const { page } of visitors) {
            await goHome(page);
            const input = await openSearchDialog(page);
            await input.fill(TWO_VISITORS_QUERY);
          }
          await Promise.all(
            visitors.map(({ page, rec }) =>
              rec.step(
                'search',
                'search: one event per visitor, own sessionId and searchId; one is norse_api, the one that joined it norse_cache with resultsFromSearchId = the other',
                () => submitSearchDialog(page),
                { results: true },
              ),
            ),
          );
          const [sessionA, sessionB] = [await sessionOf(a), await sessionOf(b)];
          expect(sessionA, 'Both visitors have one session').not.toBe(sessionB);
          for (const { rec } of visitors) {
            expect(
              rec.shownResults()[0].length,
              `"${TWO_VISITORS_QUERY}" found nothing: no cards to compare`,
            ).toBeGreaterThan(0);
          }
          const [rowA] = await expectSearchesStored(
            sessionA,
            recA.shownResults(),
          );
          const [rowB] = await expectSearchesStored(
            sessionB,
            recB.shownResults(),
          );
          return [rowA, rowB];
        }),
      );
    } finally {
      await Promise.all(contexts.map((c) => c.close()));
    }
  }

  test('S33 two visitors run the same search at the same time (ISS-2955)', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(TWO_VISITORS_ATTEMPTS * testInfo.timeout);
    for (let attempt = 1; attempt <= TWO_VISITORS_ATTEMPTS; attempt++) {
      const rows = await sameSearchByTwoVisitors(browser, testInfo, attempt);
      for (const row of rows) {
        expect(row).toMatchObject({
          query: TWO_VISITORS_QUERY,
          query_type: 'text',
        });
      }
      expect(rows[0].search_id).not.toBe(rows[1].search_id);

      // The search page never writes a text search to Redis
      // (`isCacheableSearch`), so `norse_cache` means that it joined a search
      // in flight.
      const joined = rows.filter((row) => row.served_from === 'norse_cache');
      if (joined.length === 0) continue;
      expect(
        joined,
        `Norse answered both searches: is another "${TWO_VISITORS_QUERY}" search running, or is one in Redis?`,
      ).toHaveLength(1);
      const source = rows.find((row) => row !== joined[0]);
      expect(joined[0].results_from_search_id).toBe(source?.search_id);
      testInfo.annotations.push({
        type: 'searches overlapped',
        description: `attempt ${attempt} of ${TWO_VISITORS_ATTEMPTS}`,
      });
      return;
    }
    throw new Error(
      `The two searches did not overlap in ${TWO_VISITORS_ATTEMPTS} attempts, so the join was not tested: each went to Norse-API on its own`,
    );
  });

  test('S12 search, open a result, back, next page', async ({
    page,
  }, testInfo) => {
    await recorded(page, testInfo, 'S12-session-chain', async (rec) => {
      await searchWithLocation(page, rec);
      const opened = await openResult(page, rec, 1);
      await rec.step(
        'back',
        'no event: as S10',
        async () => {
          await page.goBack();
          await waitForSearchResultsSettled(page);
        },
        { results: true },
      );
      const next = page.getByTestId('pagination-next');
      test.skip(
        !(await appears(next)),
        'One page of results only: no next page to open',
      );
      await rec.step(
        'next_page',
        'search: page 2, refinementType next_page, parentRequestId = the search on screen; every event of the scenario has the same sessionId',
        async () => {
          await next.click();
          await expectPageUrl(
            page,
            (u) => Number(u.searchParams.get('page') ?? '1') === 2,
          );
          await waitForSearchResultsSettled(page);
        },
        { results: true },
      );
      const [search, located, back, second] = rec.shownResults();
      expect(back, 'Back shows other results').toEqual(located);
      const [, locatedRow, secondRow] = await expectSearchesStored(
        await sessionOf(page),
        [search, located, second],
        { pages: [1, 1, 2] },
      );
      expectFollows(secondRow, locatedRow, 'next_page');
      await expectResourceFetchStored(await sessionOf(page), {
        outcome: 'found',
        service_at_location_id: opened.serviceAtLocationId,
        search_id: String(locatedRow.search_id),
        rank: opened.rank,
        entry: 'search_card',
      });
    });
  });

  /**
   * The latest page-1 search of this page's session, as the analytics DB
   * stores it. Needs the analytics writer running against the local DB.
   */
  async function storedSearch(page: Page): Promise<StoredSearchRow> {
    skipDbChecksWhenOff();
    const sessionId = await getSessionId(page);
    expect(sessionId, 'No session-id cookie').toBeTruthy();
    let row: StoredSearchRow | undefined;
    await expect
      .poll(
        async () => {
          row = (await getStoredSearchRows(sessionId as string))
            .filter((r) => r.page === 1)
            .at(-1);
          return row !== undefined;
        },
        {
          timeout: STORED_EVENT_TIMEOUT_MS,
          message: `No stored search for session ${sessionId}: is the analytics writer running?`,
        },
      )
      .toBe(true);
    return row as StoredSearchRow;
  }

  /**
   * The searchId of the results on screen, from the analytics DB: the latest
   * page-1 search of the session whose `results` start with the cards shown,
   * once at least `searches` page-1 searches of the session are stored (so an
   * earlier search with the same results is not taken for it).
   */
  async function searchIdOnScreen(
    page: Page,
    searches: number,
  ): Promise<string> {
    // Without the DB: any id will do, the record keeps the one that was sent.
    if (isAnalyticsDbOff) return expect.any(String) as unknown as string;
    const sessionId = await sessionOf(page);
    const ids = await getResultIds(page);
    let searchId: string | undefined;
    await expect
      .poll(
        async () => {
          const rows = (await getStoredSearchRows(sessionId)).filter(
            (r) => r.page === 1,
          );
          if (rows.length < searches) return false;
          searchId = rows
            .filter((r) => {
              const results = (r.results as string[] | null) ?? [];
              return (
                JSON.stringify(results.slice(0, ids.length)) ===
                JSON.stringify(ids)
              );
            })
            .at(-1)?.search_id as string | undefined;
          return searchId !== undefined;
        },
        {
          timeout: STORED_EVENT_TIMEOUT_MS,
          message: `No stored search of session ${sessionId} with the results on screen`,
        },
      )
      .toBe(true);
    return searchId as string;
  }

  /**
   * Home with the browser location allowed → wait for the user-coords cookie →
   * text search for `query`, no location. Each scenario has its own query: two
   * identical searches in flight share one Norse-API call (ISS-2955), and the
   * second one is then a norse_cache event without userPlace.
   */
  async function searchWithBrowserLocation(
    page: Page,
    rec: AnalyticsRecorder,
    query: string,
  ) {
    await goHome(page);
    await rec.step(
      'browser_location',
      'no event: the page stores the rounded browser location in the user-coords cookie',
      () =>
        expect
          .poll(
            async () =>
              (await page.context().cookies()).some(
                (c) => c.name === 'user-coords' && c.value !== '',
              ),
            { timeout: UI_SHELL_TIMEOUT_MS },
          )
          .toBe(true),
    );
    await rec.step(
      'search',
      'search: userPlace from x-user-coords (zip, city, county, countyFips, state), place null',
      async () => {
        await performSearch(page, {
          query,
          query_label: query,
          query_type: 'text',
        });
        await waitForSearchResultsSettled(page);
      },
      { results: true },
    );
  }

  test.describe('browser location in Oakland', () => {
    test.use({ geolocation: OAKLAND, permissions: ['geolocation'] });

    test('S16 user county FIPS from the browser location', async ({
      page,
    }, testInfo) => {
      await recorded(page, testInfo, 'S16-user-county-fips', (rec) =>
        searchWithBrowserLocation(page, rec, 'food pantry'),
      );
      const row = await storedSearch(page);
      expect(row.user_county_fips).toBe('06001');
      expect(row.user_county).toBe('Alameda County');
      expect(row.user_state).toBe('CA');
    });

    test('S23 a search from the Norse cache keeps the visitor location (ISS-3169)', async ({
      page,
    }, testInfo) => {
      await recorded(page, testInfo, 'S23-cache-user-place', async (rec) => {
        await goHome(page);
        await rec.step(
          'browser_location',
          'no event: the page stores the rounded browser location in the user-coords cookie',
          () =>
            expect
              .poll(
                async () =>
                  (await page.context().cookies()).some(
                    (c) => c.name === 'user-coords' && c.value !== '',
                  ),
                { timeout: UI_SHELL_TIMEOUT_MS },
              )
              .toBe(true),
        );
        await rec.step(
          'taxonomy_search',
          'search: queryType taxonomy; norse_api, or norse_cache when an earlier run cached it; userPlace Oakland',
          async () => {
            await performSearch(page, {
              query: tenant.taxonomy.code,
              query_label: tenant.taxonomy.label,
              query_type: 'taxonomy',
            });
            await waitForSearchResultsSettled(page);
          },
          { results: true },
        );
        await rec.step(
          'same_search_again',
          'search: servedFrom norse_cache, userPlace from userCoordinates, the same as the first row',
          async () => {
            await page.reload({ waitUntil: 'domcontentloaded' });
            await waitForSearchResultsSettled(page);
          },
          { results: true },
        );
      });

      skipDbChecksWhenOff();
      const sessionId = (await getSessionId(page)) as string;
      let rows: Awaited<ReturnType<typeof getStoredSearchRows>> = [];
      await expect
        .poll(
          async () => {
            rows = (await getStoredSearchRows(sessionId)).filter(
              (r) => r.page === 1,
            );
            return rows.length;
          },
          {
            timeout: STORED_EVENT_TIMEOUT_MS,
            message: `Expected two stored searches for session ${sessionId}`,
          },
        )
        .toBeGreaterThanOrEqual(2);
      const fromCache = rows[rows.length - 1];
      expect(fromCache.served_from).toBe('norse_cache');
      expect(fromCache.user_county_fips).toBe('06001');
      expect(fromCache.user_county).toBe('Alameda County');
      expect(fromCache.user_state).toBe('CA');
      const userFields = (row: (typeof rows)[number]) =>
        Object.fromEntries(
          Object.entries(row).filter(([key]) => key.startsWith('user_')),
        );
      expect(userFields(fromCache)).toEqual(userFields(rows[0]));
    });
  });

  test.describe('browser location in San Francisco', () => {
    test.use({ geolocation: SAN_FRANCISCO, permissions: ['geolocation'] });

    test('S17 no county and no county FIPS where OpenCage has none', async ({
      page,
    }, testInfo) => {
      await recorded(page, testInfo, 'S17-user-no-county-fips', (rec) =>
        searchWithBrowserLocation(page, rec, 'rent assistance'),
      );
      const row = await storedSearch(page);
      expect(row.user_city).toBe('San Francisco');
      expect(row.user_state).toBe('CA');
      expect(row.user_zip).toMatch(/^\d{5}$/);
      expect(row.user_county).toBeNull();
      expect(row.user_county_fips).toBeNull();
    });
  });

  test('S18 place county FIPS of a radius search', async ({
    page,
  }, testInfo) => {
    await recorded(page, testInfo, 'S18-place-county-fips', async (rec) => {
      // Off Oakland's centre, so the link is not turned into a city (Region) search.
      const url = searchPageUrl({
        query: 'legal aid',
        query_label: 'legal aid',
        query_type: 'text',
        coords: '-122.26,37.8',
        distance: '10',
      });
      await rec.step(
        'search',
        'search: place mode radius, distance 10, cell 37.80,-122.26, countyFips 06001',
        async () => {
          await page.goto(url, { waitUntil: 'domcontentloaded' });
          await waitForSearchResultsSettled(page);
        },
        { results: true },
      );
    });
    const row = await storedSearch(page);
    expect(row.place_mode).toBe('radius');
    expect(row.place_county_fips).toBe('06001');
    expect(row.place_county).toBe('Alameda County');
  });

  test.describe('area searches (ISS-3141)', () => {
    test.skip(
      getCurrentTenantKey() !== 'WA',
      'The county, city and ZIP of these searches are in Washington',
    );

    /** A deep link to an area search: the Region alone, no radius. */
    async function areaSearch(
      page: Page,
      rec: AnalyticsRecorder,
      query: string,
      region: string,
    ) {
      await rec.step(
        'search',
        `search: place mode region for ${region}, cell null, fields of the Region`,
        async () => {
          await page.goto(
            searchPageUrl({
              query,
              query_label: query,
              query_type: 'text',
              region,
            }),
            { waitUntil: 'domcontentloaded' },
          );
          await waitForSearchResultsSettled(page);
        },
        { results: true },
      );
    }

    test('S19 a county: county FIPS, county name and state', async ({
      page,
    }, testInfo) => {
      await recorded(page, testInfo, 'S19-area-county', (rec) =>
        areaSearch(page, rec, 'senior meals', 'county:53033'),
      );
      const row = await storedSearch(page);
      expect(row.place_mode).toBe('region');
      expect(row.place_cell).toBeNull();
      expect(row.place_county_fips).toBe('53033');
      expect(row.place_county).toBe('King County');
      expect(row.place_state).toBe('WA');
      expect(row.place_zip).toBeNull();
      expect(row.place_city).toBeNull();
    });

    test('S20 a city: city name and state, no county', async ({
      page,
    }, testInfo) => {
      await recorded(page, testInfo, 'S20-area-city', (rec) =>
        areaSearch(page, rec, 'utility help', 'place:5363000'),
      );
      const row = await storedSearch(page);
      expect(row.place_mode).toBe('region');
      expect(row.place_city).toBe('Seattle');
      expect(row.place_state).toBe('WA');
      expect(row.place_county).toBeNull();
      expect(row.place_county_fips).toBeNull();
    });

    test('S21 a ZIP: the zip and its state, no county', async ({
      page,
    }, testInfo) => {
      await recorded(page, testInfo, 'S21-area-zip', (rec) =>
        areaSearch(page, rec, 'tax preparation', 'zip:98101'),
      );
      const row = await storedSearch(page);
      expect(row.place_mode).toBe('region');
      expect(row.place_zip).toBe('98101');
      expect(row.place_state).toBe('WA');
      expect(row.place_county).toBeNull();
      expect(row.place_county_fips).toBeNull();
    });
  });

  /** The `filters[key][n]=value` parameters of a results URL, as the event stores them. */
  function filtersInUrl(url: string): string[] {
    const entries: string[] = [];
    for (const [name, value] of new URL(url).searchParams) {
      const key = /^filters\[(.+?)\]\[\d+\]$/.exec(name)?.[1];
      if (key && value.trim()) entries.push(`${key.trim()}:${value.trim()}`);
    }
    return [...new Set(entries)].sort();
  }

  test('S22 result-panel filters (ISS-3144): key:value entries in filters', async ({
    page,
  }, testInfo) => {
    // Its own query: see searchWithBrowserLocation.
    const query = 'clothing closet';
    let expected: string[] = [];
    await recorded(page, testInfo, 'S22-filters', async (rec) => {
      await rec.step(
        'search',
        'search without filters: filters is an empty list',
        async () => {
          await page.goto(
            searchPageUrl({ query, query_label: query, query_type: 'text' }),
            { waitUntil: 'domcontentloaded' },
          );
          await waitForSearchResultsSettled(page);
        },
        { results: true },
      );
      await rec.step(
        'filter',
        'a link with result-panel filters: filters holds their key:value',
        async () => {
          // The local tenant shows no filter panel, so the filters come in the
          // URL, as in a shared link with ticked filters.
          const url = new URL(
            searchPageUrl({ query, query_label: query, query_type: 'text' }),
          );
          url.searchParams.set('filters[languages][0]', 'Spanish');
          url.searchParams.set('filters[languages][1]', 'English');
          expected = filtersInUrl(url.href);
          await page.goto(url.href, { waitUntil: 'domcontentloaded' });
          await waitForSearchResultsSettled(page);
        },
        { results: true },
      );
    });

    skipDbChecksWhenOff();
    const sessionId = (await getSessionId(page)) as string;
    let rows: Awaited<ReturnType<typeof getStoredSearchRows>> = [];
    await expect
      .poll(
        async () => {
          rows = (await getStoredSearchRows(sessionId)).filter(
            (r) => r.page === 1,
          );
          return rows.length;
        },
        {
          timeout: STORED_EVENT_TIMEOUT_MS,
          message: `Expected two stored searches for session ${sessionId}`,
        },
      )
      .toBeGreaterThanOrEqual(2);
    expect(rows[0].filters).toEqual([]);
    expect(rows.at(-1)?.filters).toEqual(expected);
  });

  // ---- M2 browser events (ISS-3172–3175) ----

  /**
   * Whether `locator` shows up within `timeout`: config- and CMS-driven parts
   * render after the shell, so an absent control is only absent after a wait.
   */
  async function appears(
    locator: ReturnType<Page['locator']>,
    timeout = OPTIONAL_CONTROL_TIMEOUT_MS,
  ): Promise<boolean> {
    return locator
      .waitFor({ state: 'visible', timeout })
      .then(() => true)
      .catch(() => false);
  }

  /** Seattle, inside WA: a browser location, so directions have an origin and are a link. */
  const SEATTLE = { latitude: 47.6062, longitude: -122.3321 };

  /** Waits for the page to store the browser location (user-coords cookie). */
  async function waitForUserCoords(page: Page) {
    await expect
      .poll(
        async () =>
          (await page.context().cookies()).some(
            (c) => c.name === 'user-coords' && c.value !== '',
          ),
        { timeout: UI_SHELL_TIMEOUT_MS },
      )
      .toBe(true);
  }

  /** The card of the result at 1-based `rank`. */
  function resultCard(page: Page, rank: number) {
    return page
      .getByTestId('result-card')
      .filter({ has: page.getByTestId('resource-link') })
      .nth(rank - 1);
  }

  /** A control that sends a listing click, and how to find it in a card or on the resource page. */
  type ListingControl = {
    event: string;
    selector: string;
  };

  /** Website links: the Datum link is labelled `Website: <url>` (page-resource `website`). */
  const WEBSITE_DATUM = 'a[aria-label^="Website: "]';
  /** GetDirectionsButton's link (`buildMapsUrl`); a `<button>` while it lacks an origin. */
  const DIRECTIONS_LINK = 'a[href^="https://www.google.com/maps/"]';

  const CARD_CONTROLS: ListingControl[] = [
    { event: 'phone_click', selector: 'a[href^="tel:"]' },
    { event: 'website_click', selector: WEBSITE_DATUM },
    {
      event: 'website_button_click',
      selector: `a[target="_blank"][href^="http"]:not(${WEBSITE_DATUM}):not(${DIRECTIONS_LINK})`,
    },
    { event: 'direction_click', selector: DIRECTIONS_LINK },
    {
      event: 'resource_details_click',
      selector: 'a[href*="/search/"]:not([data-testid="resource-link"])',
    },
  ];

  const RESOURCE_PAGE_CONTROLS: ListingControl[] = [
    { event: 'phone_click', selector: 'a[href^="tel:"]' },
    { event: 'email_click', selector: 'a[href^="mailto:"]' },
    { event: 'website_click', selector: WEBSITE_DATUM },
    { event: 'direction_click', selector: DIRECTIONS_LINK },
  ];

  /**
   * Clicks `control` inside `scope` without leaving the page and returns the
   * one event the click sent for `serviceAtLocationId`, or null when `scope`
   * has no such control.
   */
  async function clickListingControl(
    page: Page,
    rec: AnalyticsRecorder,
    scope: ReturnType<Page['locator']>,
    control: ListingControl,
    serviceAtLocationId: string,
    rank: number,
    expectText: string,
  ): Promise<CapturedBrowserEvent | null> {
    const target = scope.locator(control.selector).first();
    if (!(await target.isVisible())) return null;
    await rec.step(
      control.event,
      expectText,
      async () => {
        await keepNextClickOnPage(page, () => target.click());
      },
      { clicked: () => ({ serviceAtLocationId, rank }) },
    );
    return rec.browser.one(
      control.event,
      (e) => e.serviceAtLocationId === serviceAtLocationId,
    );
  }

  /**
   * Controls every run must click: the rest depend on the listing's data and
   * are reported in the test's annotations when absent. With a browser
   * location, directions are a link on every card and page with an address.
   * WA's first cards have every card control.
   */
  const REQUIRED_CARD_CLICKS =
    getCurrentTenantKey() === 'WA'
      ? CARD_CONTROLS.map((control) => control.event)
      : ['phone_click', 'direction_click'];
  const REQUIRED_RESOURCE_PAGE_CLICKS = ['direction_click'];

  test.describe('listing clicks, browser location in Seattle', () => {
    test.use({ geolocation: SEATTLE, permissions: ['geolocation'] });

    test('S24 clicks on result cards (ISS-3174)', async ({
      page,
    }, testInfo) => {
      await recorded(page, testInfo, 'S24-card-clicks', async (rec) => {
        await searchWithLocation(page, rec);
        await waitForUserCoords(page);
        const searchId = await searchIdOnScreen(page, 2);
        const ids = await getResultIds(page);
        const sent: CapturedBrowserEvent[] = [];
        const missing: string[] = [];
        // Each control on the first card of the page that has it.
        for (const control of CARD_CONTROLS) {
          let event: CapturedBrowserEvent | null = null;
          for (
            let rank = 1;
            rank <= Math.min(ids.length, 10) && !event;
            rank++
          ) {
            event = await clickListingControl(
              page,
              rec,
              resultCard(page, rank),
              control,
              ids[rank - 1],
              rank,
              `${control.event}: placement search_card, searchId = the search on screen, rank = clicked.rank`,
            );
            if (event) {
              expect(event).toMatchObject({
                serviceAtLocationId: ids[rank - 1],
                placement: 'search_card',
                searchId,
                rank,
              });
              sent.push(event);
            }
          }
          if (!event) missing.push(control.event);
        }
        testInfo.annotations.push({
          type: 'card controls not on the first cards',
          description: missing.join(', ') || 'none',
        });
        for (const event of REQUIRED_CARD_CLICKS) {
          expect(missing, `No card on the page sent ${event}`).not.toContain(
            event,
          );
        }
        await expectBrowserEventsStored(
          'resource_interaction_events',
          sent,
          await sessionOf(page),
        );
      });
    });

    test('S25 clicks on the resource page (ISS-3173)', async ({
      page,
    }, testInfo) => {
      await recorded(
        page,
        testInfo,
        'S25-resource-page-clicks',
        async (rec) => {
          await searchWithLocation(page, rec);
          await waitForUserCoords(page);
          const searchId = await searchIdOnScreen(page, 2);
          const opened = await openResult(page, rec, 2);
          await expectOpenedFromResults(
            page,
            rec,
            opened,
            searchId,
            'search_card',
          );
          const sent: CapturedBrowserEvent[] = [];
          const missing: string[] = [];
          for (const control of RESOURCE_PAGE_CONTROLS) {
            const event = await clickListingControl(
              page,
              rec,
              page.locator('main'),
              control,
              opened.serviceAtLocationId,
              opened.rank,
              `${control.event}: placement resource_page, searchId and rank of the result click that opened the page`,
            );
            if (!event) {
              missing.push(control.event);
              continue;
            }
            expect(event).toMatchObject({
              placement: 'resource_page',
              searchId,
              rank: opened.rank,
            });
            sent.push(event);
          }
          testInfo.annotations.push({
            type: 'resource page controls missing',
            description: missing.join(', ') || 'none',
          });
          for (const event of REQUIRED_RESOURCE_PAGE_CLICKS) {
            expect(missing, `The resource page sent no ${event}`).not.toContain(
              event,
            );
          }
          await expectBrowserEventsStored(
            'resource_interaction_events',
            sent,
            await sessionOf(page),
          );
        },
      );
    });
  });

  test('S26 resource_viewed from another site: entry external', async ({
    page,
  }, testInfo) => {
    const id = getDirectResourceIdForCurrentTenant();
    test.skip(!id, 'This tenant has no directResourceId fixture');
    await recorded(page, testInfo, 'S26-external', async (rec) => {
      // A link on another site, clicked: the browser keeps its referrer
      // through Norse's redirects (`/en/…` → `/…`), as for a real visitor.
      // goto's `referer` would only set the first request's header. Plain
      // http: from https the browser drops the referrer on a downgrade.
      const external = 'http://external.example/';
      await page.route(external, (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: `<a id="to-resource" href="${resourceUrl(id!)}">resource</a>`,
        }),
      );
      await page.goto(external);
      await rec.step(
        'external_link',
        'resource_fetch: entry deep_link; resource_viewed entry external (document.referrer of another site)',
        async () => {
          await page.click('#to-resource');
          await expectPageUrl(page, isSearchResourceDetailUrl);
          await waitForPageStabilized(page);
        },
      );
      const viewed = await rec.browser.one(
        'resource_viewed',
        (e) => e.serviceAtLocationId === id,
      );
      expect(viewed.entry).toBe('external');
      await expectBrowserEventsStored(
        'resource_interaction_events',
        [viewed],
        await sessionOf(page),
      );
    });
  });

  test('S27 share: SMS button and a shared link (entry shared)', async ({
    page,
  }, testInfo) => {
    const id = getDirectResourceIdForCurrentTenant();
    test.skip(!id, 'This tenant has no directResourceId fixture');
    await recorded(page, testInfo, 'S27-share', async (rec) => {
      await page.goto(resourceUrl(id!), {
        timeout: PAGE_LOAD_TIMEOUT_MS,
        waitUntil: 'domcontentloaded',
      });
      await waitForPageStabilized(page);
      const shortUrl = await rec.step(
        'open_share',
        'no event: the share dialog opens with a short URL',
        () => openShareDialogAndGetShortUrl(page),
      );
      const ui: CapturedBrowserEvent[] = [];
      const sms = page
        .getByTestId('share-dialog')
        .getByRole('button', { name: /sms/i });
      await expect(sms).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
      if (await sms.isEnabled()) {
        await rec.step('sms', 'sms_click: no searchId', async () => {
          await keepNextClickOnPage(page, () => sms.click());
        });
        ui.push(await rec.browser.one('sms_click'));
      } else {
        testInfo.annotations.push({
          type: 'sms_click not checked',
          description: 'SMS button disabled: no SMS provider on this tenant',
        });
      }
      // Without a short link service for this host the dialog shares the
      // full address (`shortenUrl` refused): then open what the share
      // redirect leads to, the address marked with entry=shared.
      const viaShortLink = new URL(shortUrl).pathname.includes('/share/');
      const sharedUrl = new URL(shortUrl);
      if (!viaShortLink) {
        sharedUrl.searchParams.set('entry', 'shared');
        testInfo.annotations.push({
          type: 'share redirect not checked',
          description: `No short link (${shortUrl}): opened ${sharedUrl.href}`,
        });
      }
      await rec.step(
        'open_shared_link',
        'resource_viewed entry shared (the share redirect marks the address with entry=shared; the page removes it)',
        async () => {
          await page.goto(sharedUrl.href, {
            timeout: PAGE_LOAD_TIMEOUT_MS,
            waitUntil: 'domcontentloaded',
          });
          await expectPageUrl(page, isSearchResourceDetailUrl);
          await waitForPageStabilized(page);
        },
      );
      const shared = await rec.browser.one(
        'resource_viewed',
        (e) => e.serviceAtLocationId === id && e.entry === 'shared',
      );
      await expect
        .poll(() => new URL(page.url()).searchParams.get('entry'))
        .toBeNull();
      const sessionId = await sessionOf(page);
      await expectBrowserEventsStored(
        'resource_interaction_events',
        [shared],
        sessionId,
      );
      if (ui.length)
        await expectBrowserEventsStored('ui_events', ui, sessionId);
    });
  });

  test('S28 safe exit (sendBeacon)', async ({ page }, testInfo) => {
    await recorded(page, testInfo, 'S28-safe-exit', async (rec) => {
      await goHome(page);
      const safeExit = page.locator('a[data-quick-exit]:visible').first();
      test.skip(!(await appears(safeExit)), 'Safe exit is off for this tenant');
      await rec.step(
        'safe_exit',
        'safe_exit_click, sent at once with sendBeacon',
        async () => {
          await keepNextClickOnPage(page, () => safeExit.click());
        },
      );
      // Sent at once, not after the queue's 5 s.
      const exit = await rec.browser.one(
        'safe_exit_click',
        undefined,
        BROWSER_EVENT_AT_ONCE_TIMEOUT_MS,
      );
      await expectBrowserEventsStored(
        'ui_events',
        [exit],
        await sessionOf(page),
      );
    });
  });

  test('S29 home page: callout, alert and highlight clicks (ISS-3175)', async ({
    page,
  }, testInfo) => {
    await recorded(page, testInfo, 'S29-home-clicks', async (rec) => {
      await goHome(page);
      const controls = [
        {
          event: 'callout_click',
          testId: 'home-callout-link',
          check: (e: CapturedBrowserEvent) =>
            expect(
              e.calloutType,
              'callout_click without calloutType',
            ).toBeTruthy(),
        },
        {
          event: 'alert_click',
          testId: 'home-alert-link',
          check: (e: CapturedBrowserEvent) =>
            expect(String(e.title ?? '').length).toBeLessThanOrEqual(200),
        },
        {
          event: 'highlight_click',
          testId: 'home-highlight-button',
          check: (e: CapturedBrowserEvent) =>
            expect(String(e.title ?? '').length).toBeLessThanOrEqual(200),
        },
      ];
      const sent: CapturedBrowserEvent[] = [];
      const missing: string[] = [];
      for (const control of controls) {
        const target = page.getByTestId(control.testId).first();
        if (!(await appears(target))) {
          missing.push(control.event);
          continue;
        }
        await rec.step(
          control.event,
          `${control.event}, no searchId`,
          async () => {
            await keepNextClickOnPage(page, () => target.click());
          },
        );
        const event = await rec.browser.one(control.event);
        control.check(event);
        expect(event.searchId).toBeUndefined();
        sent.push(event);
      }
      testInfo.annotations.push({
        type: 'home controls missing',
        description: missing.join(', ') || 'none',
      });
      // WA's home page has an alert with a button, on local and deployed sites.
      if (getCurrentTenantKey() === 'WA') {
        expect(missing).not.toContain('alert_click');
      }
      test.skip(
        sent.length === 0,
        'The home page has no linked callout, alert button or highlight button',
      );
      await expectBrowserEventsStored('ui_events', sent, await sessionOf(page));
    });
  });

  test('S31 a returning visitor: the same visitorId in a new session (ISS-3178)', async ({
    page,
  }, testInfo) => {
    await recorded(page, testInfo, 'S31-returning-visitor', async (rec) => {
      await rec.step(
        'first_visit',
        'visit_link: isNewVisitor true, a new visitorId',
        () => goHome(page),
      );
      const first = await rec.browser.one('visit_link');
      const firstSession = await sessionOf(page);
      expect(first.isNewVisitor).toBe(true);
      expect(first.visitorId).toBeTruthy();

      await rec.step(
        'second_page',
        'no visit_link: one per session',
        async () => {
          await goHome(page);
          await page.waitForTimeout(NO_BROWSER_EVENT_WAIT_MS);
        },
      );
      expect(await sessionOf(page)).toBe(firstSession);
      expect(rec.browser.find('visit_link')).toHaveLength(1);

      await rec.step(
        'return_visit',
        'visit_link: isNewVisitor false, the same visitorId, another session',
        async () => {
          await endSession(page);
          await goHome(page);
        },
      );
      const again = await rec.browser.one(
        'visit_link',
        (e) => e.eventId !== first.eventId,
      );
      const secondSession = await sessionOf(page);
      expect(secondSession).not.toBe(firstSession);
      expect(again.isNewVisitor).toBe(false);
      expect(again.visitorId).toBe(first.visitorId);
      testInfo.annotations.push({
        type: 'first session',
        description: firstSession,
      });

      await expectVisitLinksStored([
        { link: first, sessionId: firstSession },
        { link: again, sessionId: secondSession },
      ]);
    });
  });

  test.describe('signed in', () => {
    test.skip(
      !hasTestCredentials,
      'No test credentials (TEST_USER_PASSWORD): favourites need a signed-in user',
    );

    test('S30 add a result to a favourite list (ISS-3173)', async ({
      page,
    }, testInfo) => {
      const listName = `E2E Analytics ${Date.now()}`;
      await recorded(page, testInfo, 'S30-favorite', async (rec) => {
        await loginViaKeycloak(page);
        await goToFavorites(page);
        await page.getByTestId('create-list-btn').click();
        await page.locator('#name').fill(listName);
        try {
          await page.getByTestId('create-list-submit-btn').click();
          await expect(page.getByText('List created')).toBeVisible({
            timeout: ASYNC_UI_TIMEOUT_MS,
          });
          await searchWithLocation(page, rec);
          const searchId = await searchIdOnScreen(page, 2);
          const [first] = await getResultIds(page);
          await rec.step(
            'add_to_list',
            'favorite_add_to_list: placement search_card, searchId, rank 1, favoriteListId = the new list',
            async () => {
              await openFavoritesDialogForList(page, listName);
              const add = await getFavoritesDialogListActionButton(
                page,
                listName,
                'add-to-list-btn',
              );
              await add.click();
              await expect(page.getByText('Added to list')).toBeVisible({
                timeout: ASYNC_UI_TIMEOUT_MS,
              });
            },
            { clicked: () => ({ serviceAtLocationId: first, rank: 1 }) },
          );
          const added = await rec.browser.one('favorite_add_to_list');
          expect(added).toMatchObject({
            serviceAtLocationId: first,
            placement: 'search_card',
            searchId,
            rank: 1,
          });
          expect(added.favoriteListId).toBeTruthy();
          await expectBrowserEventsStored(
            'resource_interaction_events',
            [added],
            await sessionOf(page),
          );
        } finally {
          await page.keyboard.press('Escape');
          await goToFavorites(page);
          await deleteFavoriteList(page, listName);
          // The last action of the test: closing the page before the server
          // answered would leave the list on the test account.
          await expect(favoriteListCardByExactName(page, listName)).toHaveCount(
            0,
            { timeout: ASYNC_UI_TIMEOUT_MS },
          );
        }
      });
    });
  });
});
