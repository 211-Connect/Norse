import { defineConfig, devices } from '@playwright/test';

import {
  getBaseUrlForCurrentTenant,
  getCmsBaseUrlForCurrentTenant,
} from './e2e/fixtures/tenants';
import { DEFAULT_ACTION_TIMEOUT_MS, TEST_TIMEOUT_MS } from './e2e/timeouts';

function resolveBaseURL(): string {
  if (process.env.E2E_BASE_URL) {
    return process.env.E2E_BASE_URL;
  }
  // When a tenant/env is explicitly selected, derive the base URL from the
  // fixture. Otherwise keep the historical localhost default for bare runs.
  if (process.env.E2E_TENANT_KEY || process.env.E2E_TENANT_ENV) {
    return getBaseUrlForCurrentTenant();
  }
  return 'http://localhost:3000';
}

export const baseURL = resolveBaseURL();

/**
 * Playwright E2E test configuration for Norse.
 *
 * By default tests run against http://localhost:3000.
 * Override with environment variable:
 *
 *   E2E_BASE_URL=https://staging.example.com
 *
 * Or select a tenant/environment and the base URL is derived from
 * e2e/fixtures/tenants.ts:
 *
 *   E2E_TENANT_KEY=WA E2E_TENANT_ENV=dev
 *
 * For authenticated tests (Favorites), provide:
 *   TEST_USER_EMAIL=...
 *   TEST_USER_PASSWORD=...
 *
 * TEST_USER_EMAIL can be omitted when E2E_TENANT_KEY/E2E_TENANT_ENV are set;
 * it is derived as test-<tenant>-<env>@c211.io from the fixture.
 */
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 1 : undefined,
  reporter: [['html', { open: 'never' }], ['list']],
  expect: {
    /** @see e2e/timeouts `DEFAULT_ACTION_TIMEOUT_MS` / `E2E_DEFAULT_ACTION_TIMEOUT_MS` */
    timeout: DEFAULT_ACTION_TIMEOUT_MS,
  },
  /**
   * Per-test ceiling only. Each expect/goto uses `e2e/timeouts` (e.g. 20s
   * `SEARCH_NAV_TIMEOUT_MS` per URL wait) so failures name the action; this
   * value must be large enough for long flows. @see E2E_TEST_TIMEOUT_MS
   */
  timeout: TEST_TIMEOUT_MS,

  use: {
    baseURL,
    /**
     * Per locator action (click, fill, …). @see e2e/timeouts
     * `DEFAULT_ACTION_TIMEOUT_MS` — must match `expect.timeout` for consistency.
     */
    actionTimeout: DEFAULT_ACTION_TIMEOUT_MS,
    launchOptions: {
      slowMo: Number(process.env.PW_SLOWMO ?? 0),
    },
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    locale: 'en',
  },

  projects: [
    {
      name: 'search-taxonomy',
      testMatch: [
        '**/search-taxonomy.spec.ts',
        '**/search-suggestions.spec.ts',
        '**/search-guide-close.spec.ts',
        '**/search-v2-walk-0102.spec.ts',
      ],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'site-version',
      testMatch: ['**/site-version.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'translations',
      testMatch: ['**/translations.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'search-geocode',
      testMatch: ['**/search-location-geocode.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'area-search',
      testMatch: ['**/search-area.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-empty-submit',
      testMatch: ['**/search-v2-empty-submit.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-suggestions',
      testMatch: ['**/search-v2-suggestions.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-back-popups',
      testMatch: ['**/search-v2-back-popups.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-location-box',
      testMatch: ['**/search-v2-location-box.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-card-text-size',
      testMatch: ['**/search-v2-card-text-size.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-card-title-favorite-gap',
      testMatch: ['**/search-v2-card-title-favorite-gap.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-map-card-link',
      testMatch: ['**/search-v2-map-card-link.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-matches-calm-map',
      testMatch: ['**/search-v2-matches-calm-map.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-need-tab-switch',
      testMatch: ['**/search-v2-need-tab-switch.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-need-title',
      testMatch: ['**/search-v2-need-title.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-shared-pin-counts',
      testMatch: ['**/search-v2-shared-pin-counts.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-walk-1209am',
      testMatch: ['**/search-v2-walk-1209am.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-location-bubble',
      testMatch: ['**/search-v2-location-bubble.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-answered-question',
      testMatch: ['**/search-v2-answered-question.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-partial-page',
      testMatch: ['**/search-v2-partial-page.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-card-show-more',
      testMatch: ['**/search-v2-card-show-more.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-answers-back',
      testMatch: ['**/search-v2-answers-back.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-skip-to-results-label',
      testMatch: ['**/search-v2-skip-to-results-label.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-sign-off',
      testMatch: [
        '**/search-v2-skyler-1214.spec.ts',
        '**/search-v2-skyler-walk2.spec.ts',
      ],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-early-enter',
      testMatch: ['**/search-v2-early-enter.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-question-scroll',
      testMatch: ['**/search-v2-question-scroll.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-crisis-api',
      testMatch: ['**/search-v2-crisis-api.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-crisis-answers',
      testMatch: ['**/search-v2-crisis-answers.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-emergency-reach',
      testMatch: ['**/search-v2-emergency-reach.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-crisis-layout',
      testMatch: ['**/search-v2-crisis-layout.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-crisis-lines',
      testMatch: ['**/search-v2-crisis-lines.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-mobile-toolbar',
      testMatch: ['**/search-v2-mobile-toolbar.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-sticky-back-1209',
      testMatch: ['**/search-v2-sticky-back-1209.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-walk-1209',
      testMatch: ['**/search-v2-walk-1209.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-map-framing',
      testMatch: ['**/search-v2-map-framing.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-pin-loads-below',
      testMatch: ['**/search-v2-pin-loads-below.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-mobile-map-1209',
      testMatch: ['**/search-v2-mobile-map-1209.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-sheet-1209',
      testMatch: ['**/search-v2-sheet-1209.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-filter-speed',
      testMatch: ['**/search-v2-filter-speed.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-walk-bugs-1214',
      testMatch: ['**/search-v2-walk-bugs-1214.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'search-badges',
      testMatch: ['**/search-badge-tooltip.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-load-jump',
      testMatch: ['**/search-v2-load-jump.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-break-it',
      testMatch: ['**/search-v2-break-it*.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-disability-filter',
      testMatch: ['**/search-v2-disability-filter.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-find-location',
      testMatch: ['**/search-v2-find-location.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-provider-sort',
      testMatch: ['**/search-v2-provider-sort.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-expert-view',
      testMatch: ['**/search-v2-expert-view.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-best-all',
      testMatch: ['**/search-v2-best-all.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-list-filter-counts',
      testMatch: ['**/search-v2-list-filter-counts.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-shown-number',
      testMatch: ['**/search-v2-shown-number.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-taxonomy-last-page',
      testMatch: ['**/search-v2-taxonomy-last-page.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-typed-address',
      testMatch: ['**/search-v2-typed-address.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-switch-page',
      testMatch: ['**/search-v2-switch-page.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-organization-line',
      testMatch: ['**/search-v2-organization-line.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-blank-search',
      testMatch: ['**/search-v2-blank-search.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-pin-card-data',
      testMatch: ['**/search-v2-pin-card-data.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-tablet',
      testMatch: ['**/search-v2-tablet.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-api',
      testMatch: ['**/search-v2-api.spec.ts'],
    },
    {
      name: 'v2-api-alarm',
      testMatch: ['**/search-v2-api-alarm.spec.ts'],
      workers: 1,
    },
    {
      name: 'v2-api-direct',
      testMatch: ['**/search-v2-api-direct.spec.ts'],
      workers: 1,
    },
    {
      name: 'search-dialog-location',
      testMatch: ['**/search-dialog-location.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'favorites',
      testMatch: ['**/favorites.spec.ts', '**/local-favorites.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
      workers: 1,
    },
    {
      name: 'share-link',
      testMatch: ['**/share-link.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'accessibility',
      testMatch: ['**/search-accessibility.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'ai-classification',
      testMatch: ['**/search-ai-classification.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'resource-direct-link',
      testMatch: ['**/search-resource-direct-link.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      // MBOA weekly manual QA checklist, automated. Skips for other tenants.
      name: 'mboa-qa-checklist',
      testMatch: [
        '**/mboa-qa-checklist.spec.ts',
        '**/mboa-qa-checklist-favorites.spec.ts',
      ],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-results-toolbar',
      testMatch: ['**/search-v2-results-toolbar.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-place-line',
      testMatch: ['**/search-v2-place-line.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-hotlines',
      testMatch: ['**/search-v2-hotlines.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-no-blocking-question',
      testMatch: ['**/search-v2-no-blocking-question.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-no-results',
      testMatch: ['**/search-v2-no-results.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-pin-hover',
      testMatch: ['**/search-v2-pin-hover.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'v2-result-card',
      testMatch: ['**/search-v2-result-card.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      // Every result on the search map, on every tenant.
      name: 'map-pins',
      testMatch: ['**/search-map-pins.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      // SEO landing pages, found through the HTML sitemap. Skips for tenants
      // without a `landingPages` fixture. Their redirects are in the `cms`
      // project (`e2e/cms/landing-pages.spec.ts`).
      name: 'landing-pages',
      testMatch: ['**/landing-pages.spec.ts'],
      testIgnore: ['**/cms/**'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      // Titles and canonicals of `/search` pages, on every tenant.
      name: 'search-page-seo',
      testMatch: ['**/search-page-seo.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      // Printable guides (docs/guides.md): making and downloading, share
      // links, home section, ready-made guides. Skips for tenants without a
      // `guides` fixture.
      name: 'guides',
      testMatch: ['**/guides.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL, acceptDownloads: true },
    },
    {
      // Payload CMS admin, per role. Dev CMS only, never production: the
      // tenant's `cmsBaseUrl` (e2e/fixtures/tenants.ts) has no prod key, and
      // the spec skips without it or without TEST_CMS_PASSWORD.
      // E2E_CMS_BASE_URL points it at a local dev server instead. One worker:
      // tests log the same users in, and parallel logins of one user wait on
      // its row lock while holding connections from the CMS's small Postgres
      // pool (DATABASE_POOL_MAX, default 4) until it deadlocks.
      name: 'cms',
      testMatch: ['**/cms/*.spec.ts'],
      workers: 1,
      use: {
        ...devices['Desktop Chrome'],
        baseURL:
          process.env.E2E_CMS_BASE_URL ||
          getCmsBaseUrlForCurrentTenant() ||
          'http://localhost:3000',
      },
    },
    {
      // Arcjet's real 403 (bot user agent, per-IP rate limit). Skips where
      // the tenant's `arcjetEnforced` is false (e2e/fixtures/tenants.ts).
      // One worker: the rate-limit test counts this IP's requests.
      name: 'arcjet-protection',
      testMatch: ['**/arcjet-protection.spec.ts'],
      workers: 1,
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      // The dev access gate (docs/dev-access-gate.md): pages without the e2e
      // bypass go to the emailed-code page. Skips where the gate is not
      // expected (`isDevAccessGateExpected`: production, a local server).
      name: 'dev-access-gate',
      testMatch: ['**/dev-access-gate.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      // Analytics V2 flows, on demand only: skips unless E2E_ANALYTICS=1
      // (needs local Norse, Norse-API, the analytics writer and its DB). Each test writes
      // test-results/analytics-v2/<scenario>.json for the event check.
      name: 'analytics-v2',
      testMatch: ['**/analytics-v2.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'organization',
      testMatch: [
        '**/search-organization.spec.ts',
        '**/search-organization-direct-link.spec.ts',
      ],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
  ],
});
