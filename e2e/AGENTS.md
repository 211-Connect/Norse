# Agents: e2e (Playwright)

Scope: `e2e/**`. Read this before adding or editing Playwright specs or helpers.

## Waiting rules

1. **Prefer web-first assertions and `expect.poll` over sleeps.** Never add a
   raw `page.waitForTimeout(ms)`. The one accepted exception is asserting
   "nothing changed after a keyboard action," using the named constant
   `KEYBOARD_UI_STABILITY_MS` from `timeouts.ts` — not a bare number. The
   Analytics V2 flows need the same to show that an event is not sent or
   stored twice (`*_REPEAT_WAIT_MS`, `NO_BROWSER_EVENT_WAIT_MS`).
2. **Always use the named constants in `timeouts.ts`, never a raw ms
   literal.** If nothing fits, add a new named constant with a doc comment
   explaining what it budgets for — don't inline a number.
3. **`networkidle` is a fallback, not a default.** Use
   `page.waitForLoadState('networkidle')` only where no concrete UI-completion
   signal exists (auth/IdP redirect chains, cleanup loops polling for
   transient cards). Where a signal exists — a testid becoming visible, a URL
   matching, a container appearing — assert on that instead and drop
   `networkidle`. `waitForPageStabilized()` (networkidle + toploader-hidden)
   is the accepted base primitive for "settle after navigation." On search
   results pages use `waitForSearchResultsSettled()` instead: tenant-injected
   trackers (e.g. Feathr on WA, whose requests hang 10s+) make `networkidle`
   reachable only by chance there.
4. Value comparisons across state changes (e.g. a result count compared
   before/after a language switch) must poll until the value is **stable**
   (unchanged across two reads), not just present — see
   `getResultTotalNumber` in `helpers/search.ts` for the pattern.

## Selectors

- The search box text is set per site in the CMS. Assert an empty box with
  `expectEmptySearchBar`, which reads the site's live text.
- Prefer `data-testid` and ARIA roles. Treat XPath sibling/ancestor traversal
  and Tailwind-class-based selectors as a known liability, not a pattern to
  copy (see `getFavoritesDialogListActionButton` in `helpers/favorites.ts`,
  which still uses them; hardening it to a testid requires editing app
  components and is intentionally out of scope for helper-only refactors).
- Text-based assertions on user-facing copy (`getByText('Added to list')`,
  `/nothing here yet/i`, etc.) are fragile to copywriting changes and only
  exercise English. Known, accepted risk — not blocking, but don't add more
  of them if a testid is available.

## Multi-tenant test matrix

The full suite (`search-taxonomy`, `translations`, `search-geocode`, `area-search`,
`favorites`, `accessibility`, `ai-classification`, `resource-direct-link`,
`organization`, `mboa-qa-checklist`, `map-pins`, `landing-pages`, `search-page-seo`, `guides`, `dev-access-gate`, `cms`, `search-badges`, then `arcjet-protection`) runs against the 7 tenants' dev hosts in CI — see
`.github/workflows/e2e-tests.yaml` for the matrix (tenant + environment only).
Pushes to `main` run dev only. Production runs are ad hoc: start the workflow
by hand (Actions → Run E2E Test → `environment: prod`, optionally one
`tenant`) or locally with `E2E_TENANT_ENV=prod`. The `cms` project skips on
prod (no prod `cmsBaseUrl`). See `e2e/fixtures/tenants.ts` for the per-tenant
data (base URLs, taxonomy codes/labels, broad queries, test-account emails,
`aiSearchEnabled`, `organizationSearchEnabled`, `arcjetEnforced`).

### v1 or v2 comes from the fixture

`version2Enabled` in `e2e/fixtures/tenants.ts` says per tenant and environment
whether the site runs v2 search. Use `isV2SearchEnabled()` from `e2e/helpers`
to tell v2 from v1. `site-version.spec.ts` reads the live site config (global
setup, `e2e/global-setup.ts`) and fails with a clear message when the field
differs: change the field in the PR that turns v2 on or off for a site.

The projects named `v2-*` (the v2 browser tests, `v2-api`, `v2-site-guard`) are
in the Run E2E Test workflow as one step, `--project='v2-*'`. The config loads
the browser ones only where `version2Enabled` is true, so a v1 site never runs
them, and a new `v2-*` project joins the workflow with no edit there. On a v2
site a missing v2 control is a failure: probe it with `expect(...).toBeVisible()`,
never `test.skip`. `search-v2-site-guard.spec.ts` fails a v2 site without v2 API
checks or place fixtures (and a v1 site that has v2 API checks); the workflow
fails a v2 site where every v2 browser test skipped.

The helpers hide the v1/v2 differences, so one spec serves both: run a search
with `submitSearch` (v2 runs a picked suggestion at once and asks guide
questions, which it skips), open the facets with `openFilters`, read the total
through `getResultTotalLocator` and page with `loadNextResults`.

### Arcjet bot protection

Some hosts enforce Arcjet (a 403 for headless Chromium and for a client over
the per-IP rate limit; [docs/bot-protection.md](/docs/bot-protection.md)).
Which ones is `arcjetEnforced` per tenant and environment in
`e2e/fixtures/tenants.ts`: today every prod host except WA and MBOA, no dev
host. Keep it in step with `ARCJET_ENFORCED_HOSTS` on the DO apps.

- **Getting through.** Where `arcjetEnforced` is true, the `test` from
  `e2e/helpers` adds `x-norse-e2e-bypass: $ARCJET_E2E_BYPASS_TOKEN` to every
  request its browser context sends to the base URL's origin (never to third
  parties), and the app skips Arcjet for it. Without the variable each test
  fails at once naming it. In CI it is the `ARCJET_E2E_BYPASS_TOKEN` secret.
  Always import `test` from `./helpers`; a `browser.newContext()` you open
  yourself has no bypass.
- **Testing the 403.** `arcjet-protection.spec.ts` (project
  `arcjet-protection`) sends plain API requests without the header: a `curl`
  user agent must get the branded 403 page and a 403 from `/api/search-pins`,
  and a browser user agent must be let through, then denied once it goes
  over `E2E_ARCJET_RATE_LIMIT_PER_MINUTE` (default 60, the app's
  `ARCJET_RATE_LIMIT_PER_MINUTE`). It skips where `arcjetEnforced` is false.
  The rate-limit test leaves your IP denied on that host for a while, so
  CI runs it in its own step after the suite; locally, run only the bot test
  (`--grep "bot user agent"`) unless you mean to.
- **Dev access gate.** Every dev host asks for an emailed code before any
  page ([docs/dev-access-gate.md](/docs/dev-access-gate.md)). The same header
  and token get through it, so on dev the `test` sends the bypass too
  (`isDevAccessGateExpected` in `e2e/fixtures/tenants.ts`; not production,
  not a local server; `E2E_DEV_ACCESS_GATE=1|0` overrides), from its browser
  context and from its `request` fixture. A spec that opens its own context
  uses `newBypassContext(browser, options)`; a `page.request` call or a
  `playwright.request.newContext()` gets no bypass. `dev-access-gate.spec.ts`
  (project `dev-access-gate`) checks the gate itself with contexts that have
  no bypass.
- **MBOA prod** is not enforced by Arcjet, but mn.gov puts its own bot wall
  (ShieldSquare) in front, which the bypass does not get through.

- Test accounts: one account per matrix cell, email deterministic
  (`test-<tenant>-<env>@c211.io`, e.g. `test-wa-dev@c211.io`), derived from
  the fixture unless `TEST_USER_EMAIL` is explicitly set. All accounts share
  a single `TEST_USER_PASSWORD` GitHub secret — not a per-cell secret. Each
  account must actually exist in that tenant/env's Keycloak realm with that
  shared password. To add another tenant, create its 2 accounts and add its
  matrix rows + fixture entry (including `baseUrl`) — no new secrets needed.

- Tenant is selected locally via `E2E_TENANT_KEY` (`MBOA` | `WA` | `VA` |
  `PA` | `AZ` | `SCC` | `DUPAGE`, defaults to `MBOA`); environment via
  `E2E_TENANT_ENV` (`dev` | `prod`, defaults to `dev`). When a tenant/env is
  selected, `playwright.config.ts` derives `baseURL` from the fixture; set
  `E2E_BASE_URL` to override it. With no tenant/env selected, `baseURL` still
  defaults to `http://localhost:3000`.
- No hosts-file tricks needed: tenant resolution is by request `Host` header
  (`findResourceDirectoryByHost`), so pointing `E2E_BASE_URL` at any real
  tenant domain is sufficient.
- Real data, no mocks: fixture values are live taxonomy codes/labels gathered
  by crawling each tenant's site, not invented or synthetic. All
  fixture-driven assertions stay content-presence (`> 0`, element visible),
  never exact counts, since live data changes over time — same rule that
  already applied to `BROAD_QUERIES` in `search-taxonomy.spec.ts`.
- Not every tenant has a facets/filters panel configured (currently VA and AZ
  don't). `TenantFixture.hasFacets` (`e2e/fixtures/tenants.ts`) records this;
  facet/filter-dependent tests are gated behind `hasFacetsForCurrentTenant()`
  (`test.skip` at the top of the `Search Filters` describe in
  `search-taxonomy.spec.ts`, and inside the filter-persistence test in
  `translations.spec.ts`) rather than failing or self-skipping on an empty
  checkbox count.
- `search-ai-classification.spec.ts` self-skips entirely unless
  `isAiSearchEnabledForCurrentTenant()` is true (currently WA dev, VA dev,
  and SCC on both dev and prod). Its Case B/D-derived tests do **not** self-skip or branch on the live
  classifier's outcome: each uses a real, hand-verified query from
  `tenant.aiScenarioQueries` (`e2e/fixtures/tenants.ts`) that
  deterministically triggers one specific `AiClassificationScenario`. If a
  query stops triggering the scenario it was picked for, the test should
  fail loudly — fix it by finding a new verified query, not by
  reintroducing skip/branch logic.
- `search-resource-direct-link.spec.ts` (project `resource-direct-link`)
  covers opening a resource detail URL directly (bookmark/typed-in-address
  style navigation, no search flow first), in both `en` and `es`. Uses
  `tenant.directResourceId` (`e2e/fixtures/tenants.ts`) — a real, live
  resource id per tenant — and skips (doesn't fail) for tenants without one
  yet, same convention as `hasFacets`. Currently set for all 6 tenants.
- `search-organization.spec.ts` / `search-organization-direct-link.spec.ts`
  (project `organization`) cover organization search via the autocomplete
  and via a cold `/search?organization_id={id}` URL. They require a real,
  name-unique organization fixture (`tenant.organization`) and use the
  stable organization id rather than the organization name. Organization
  search is tenant-environment-gated by `organizationSearchEnabled` and
  currently enabled for DUPAGE, SCC and WA (`e2e/fixtures/tenants.ts`).

- `search-area.spec.ts` (project `area-search`) covers area search
  ([docs/area-search.md](/docs/area-search.md)): picking a state, county, ZIP
  and (where seeded) city gives `region=<id>`, no `distance`, no radius select,
  a "Search area" legend row and `data-search-area="shown"` on `search-map`
  (the outline is on the canvas); an address and an unseeded city stay point
  searches. Also deep links, the saved-area cookie, pagination, a shared area
  link with a distance cookie, and an invalid id. Picks are real geocoder
  suggestions in `tenant.areaSearch`; `city`/`unseededCity` are optional and
  skip where missing.
- `search-map-pins.spec.ts` (project `map-pins`) covers every result on the
  search map ([docs/map-pins.md](/docs/map-pins.md)) on every tenant: an
  empty search opened by URL (v2 tenants' dialog has no empty submit), all
  pins loaded within `MAP_PINS_LOAD_TIMEOUT_MS` (it opens the legend where it
  is folded, to read its loading row), more places on the map than the list holds, the
  result total where the page shows one (`1-N of T`, T at most 10,000,
  `10,000+` past the cap; the v2 page shows none), no counts on the
  whole-directory view unless it already fits at city level (SCC), counts
  after zooming in on a shared address (from zoom 10 on v1, 8 on v2), then,
  at street level where circles no longer overlap, a click on a list circle
  (a shared address in one test, a single resource in the other) opens its
  popup on v1 and none on v2. The single-resource test loads further list
  pages until one shows. Each wheel step first leaves the map, so that a hover
  card under the pointer does not take the wheel. The canvas has no
  DOM, so the map writes `data-zoom`, `data-shown-places` and
  `data-shown-counts` on `search-map` each time it settles, and each list
  circle's focus target (`map-point`) carries `data-resources`. Popups are
  `map-site-popup` (with `map-site-popup-resource` links) and `map-popup` (with
  its `map-popup-resource` button).

- `search-page-seo.spec.ts` (project `search-page-seo`) covers what a
  `/search` page tells search engines ([docs/seo.md](/docs/seo.md), "Search
  pages") on every tenant: spam in `query_label`, `location` or the query text
  reaches no title, description or H1, and the canonical keeps only the codes
  and the region (a ZIP, which no landing page is for). Searches that equal a
  landing page are in `landing-pages.spec.ts`, which runs only where
  `tenant.landingPages[env]` is set.
- `guides.spec.ts` (project `guides`) covers printable guides
  ([docs/guides.md](/docs/guides.md)): a guide made and downloaded as a PDF
  for the dialog's first area, a share link opening on its area and closing
  back to `/guides`, the home section (where `onHome`), a ready-made guide
  downloading in one click, and the saved-area cookie opening the visitor's
  area. It runs only where `tenant.guides[env]` is set, and reads guides and
  areas from the live Guides page; the ready-made tests skip until the
  nightly check has listed some. Downloads are asserted on the `download`
  event and the file's `%PDF-` header, within `GUIDE_MAKE_TIMEOUT_MS`.
- `analytics-v2.spec.ts` (project and script `analytics-v2`) checks the
  Analytics V2 events
  ([docs/analytics-events.md](/docs/analytics-events.md)) of v1 search flows:
  browser events as the page posts them, and stored rows read with `psql` in
  the analytics DB's container. On demand only, never in CI: it skips without
  `E2E_ANALYTICS=1` and needs Norse (`ANALYTICS_V2_BROWSER_EVENTS=true`),
  Norse-API, the analytics writer and its DB running locally. Always set
  `E2E_BASE_URL`: the fixture's own URL is the deployed site. The header of
  the spec has the full command. `E2E_ANALYTICS_DB=off` skips the DB checks;
  `E2E_ANALYTICS_DB_CONTAINER`, `_USER` and `_PASSWORD` point at another DB.

## Helper module map (`e2e/helpers/`)

Barrel `index.ts` re-exports everything plus the customized `test`/`expect`
— specs import from `./helpers`, never from an individual module file.

| Module          | Contents                                                                                                                                                  |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `url.ts`        | URL predicates, `expectPageUrl`, integer/text parsing, regex-escaping utils                                                                               |
| `navigation.ts` | `goHome`, `waitForPageStabilized`, `expectAuthenticatedShell`                                                                                             |
| `search.ts`     | Search dialog, `performSearch`, `searchAndGetFirstResult`, `waitForSearchResultsSettled`, result-total/title getters, topic search, location filter setup |
| `filters.ts`    | Filter-panel helpers (`markFiltersByIds`, `markFirstNEnabledFilters`, etc.)                                                                               |
| `favorites.ts`  | Favorites navigation, list-page waits, dialog add/remove flows                                                                                            |
| `auth.ts`       | `loginViaKeycloak`                                                                                                                                        |
| `i18n.ts`       | `switchLanguage`                                                                                                                                          |
| `guides.ts`     | Guides page, guide dialog (open, first area), making a guide and checking its PDF download                                                                |
| `map.ts`        | Search map: its `data-*` readings, `waitForMapPinsLoaded`, shared list circles, wheel zoom and canvas clicks                                              |
| `cms.ts`        | Payload CMS admin: `loginToCms` (REST login), `gotoCms` (waits for the hydrated sidebar), `clickCmsNavLink`, `getCmsNavLinks`, Settings-view assertions   |
| `analytics.ts`  | Analytics V2: `AnalyticsRecorder` (a flow's steps), browser events the page posts, stored rows in the analytics DB                                        |
| `internal.ts`   | Non-exported-from-barrel internals (e.g. `isVisible` for branching logic)                                                                                 |

New helpers go in the module matching their domain, not back into a flat
file. If a helper doesn't fit an existing module, that's a signal to add one
rather than to grow `url.ts`/`navigation.ts` into a dumping ground.

## Authenticated favorites: log in once, not per test

Both `favorites.spec.ts` and `local-favorites.spec.ts` run under the same
`favorites` Playwright project — there's no separate auth-only project or
`setup` step in `playwright.config.ts`. Playwright gives every `test()` a
fresh `BrowserContext` by default, so calling `loginViaKeycloak` in a
per-test `beforeEach` would mean a full Keycloak redirect + credential fill

- submit on **every single test**, not just once. Instead, login happens
  once per file via `favorites.spec.ts`'s own `beforeAll` + `test.use`:

1. `test.beforeAll` logs in via `loginViaKeycloak` using a dedicated
   `browser.newContext({ storageState: undefined })` — the explicit
   `undefined` guarantees this context can never accidentally pick up a
   stale/leftover session file; it must always be a real, fresh login. It
   then saves that session with
   `context.storageState({ path: AUTH_STORAGE_STATE_PATH })`
   (`e2e/env.ts`, gitignored under `e2e/.auth/`).
2. `test.use({ storageState: hasAuth ? AUTH_STORAGE_STATE_PATH : undefined })`
   is declared at the top of the `describe` block. This is evaluated once at
   file-collection time (before the file on disk exists yet), but
   `storageState` is only _read_ lazily — when Playwright actually creates
   each test's `page`/`context` fixture, which happens after `beforeAll` has
   already written the file. That ordering is the load-bearing assumption
   here; if you ever see intermittent "not authenticated" failures on the
   _first_ test only, look here first.
3. `storageState` is `undefined` (not a path) when `hasTestCredentials` is
   false, so a credential-less run never tries to read a nonexistent file —
   it just skips every test in the block via the existing
   `test.skip(!hasAuth, ...)`.
4. `test.afterAll`'s cleanup uses `browser.newContext({ storageState: AUTH_STORAGE_STATE_PATH })`
   explicitly — `browser.newContext()`/`newPage()` don't inherit the
   describe-level `test.use()` override (that only applies to the
   fixture-provided `page`/`context`), so the path has to be passed again.
   It's guarded by `existsSync(AUTH_STORAGE_STATE_PATH)` first: if
   `beforeAll` itself failed (bad credentials, IdP unreachable, etc.) before
   ever writing the file, `afterAll` throws its own clear "no saved session"
   error instead of a confusing ENOENT that masks `beforeAll`'s real error.
5. Both `beforeAll` and `afterAll` call `expectAuthenticatedShell(page)`
   explicitly, even though `loginViaKeycloak` already asserts this
   internally at its own end. This is deliberate belt-and-braces: the guard
   is visible at the exact call site, so it doesn't silently depend on
   `loginViaKeycloak`'s internals never changing.
6. `test.beforeEach(async ({ page }) => { await goHome(page); })` is
   **required** here, unlike other spec files where it's just a convention —
   `test.use({ storageState })` only preloads cookies/localStorage into each
   test's fresh context, it does **not** navigate anywhere. Without this
   `beforeEach`, every test starts on a blank page and the first
   `favorites-btn`/`search-trigger` interaction fails ("white screen"). This
   used to be a side effect of the old per-test `loginViaKeycloak` call
   (which itself called `goHome`); now that login happens once in
   `beforeAll`, the per-test navigation has to be explicit. If you ever
   remove or reorder this hook, expect every test to fail immediately with
   an "element not found" error on the first interaction.

If you add more authenticated tests, put them in `favorites.spec.ts` (or
mirror this exact `test.use` + `beforeAll` + `beforeEach(goHome)` pattern in
a new file) rather than reintroducing a per-test `loginViaKeycloak` call.

**Trade-off to watch:** the captured session is reused for the whole file's
test run. If Keycloak session lifetimes are ever shortened, a very long run
could see the session expire mid-suite — not observed in practice given
current timeout budgets, but worth knowing if `favorites.spec.ts`'s
authenticated tests start failing partway through a run with auth-prompt
symptoms.

## Favorite-list naming and deletion

Every list `favorites.spec.ts` creates is tagged with a per-run `runId`
(`` `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` ``) baked into
its name (`E2E Test List <runId>`), purely to keep names unique across
concurrent runs against the same shared `TEST_USER_EMAIL`/`TEST_USER_PASSWORD`
test account/tenant — it has no bearing on cleanup. Lists are deleted by id
via `deleteFavoriteList(page, listName)` (`helpers/favorites.ts`), called
directly in the test that owns the list, not from a broad `beforeAll`/
`afterAll` sweep.

## Public list as a visitor and with an expired sign-in

Three serial tests in `favorites.spec.ts` share one public list with one
resource on it. A visitor (fresh context) sees the list and the resource
with no hearts (`remove-from-list-btn`, `favorite-btn`) and no owner
actions. "Expired sign-in" signs in from its own context (so the shared
session is untouched), ends that Keycloak session with `endKeycloakSession`
and polls `/api/auth/session` until it reports `error`: this only happens
once the access token expires, so the test waits out the realm's access
token lifespan (`SESSION_EXPIRY_*` and `ACCESS_TOKEN_EXPIRY_MARGIN_MS` in
`timeouts.ts`; it skips past `SESSION_EXPIRY_MAX_WAIT_MS`). It then opens
the list's address and its share link and expects the list, not the
sign-in page. It skips where the tenant fixture sets `cannotEndSignIn` (WA:
the browser holds no Keycloak SSO cookie). The third test deletes the list.

## MBOA QA checklist (`mboa-qa-checklist*.spec.ts`)

Project `mboa-qa-checklist` automates the MBOA team's weekly manual QA
checklist (`Connect211-QA Checklist.xlsx`, one sheet per run; automated from
the `11102026` sheet). One `test()` per checklist "Test Name" and one
`test.step()` per checklist step, labelled with the sheet's step number, so a
failure names the same step a manual tester would report.

- MBOA-only: both files `test.skip` unless `E2E_TENANT_KEY` is `MBOA` (the
  default). All data is in `fixtures/mboa-qa-checklist.ts` — guided-topic
  names, St. Paul / Duluth addresses, MN filter labels, named resources.
- `mboa-qa-checklist.spec.ts` needs no account. Its "Anonymous User Lists"
  test only touches browser-local favorites.
- `mboa-qa-checklist-favorites.spec.ts` needs `TEST_USER_PASSWORD` and creates,
  renames and deletes lists on the test account. It follows the log-in-once
  pattern above, except "Anonymous User Lists — sign in keeps local
  favorites", which tests the anonymous → signed-in sync and so signs in from
  its own fresh context. `beforeAll` deletes leftover `My New List` lists
  (step 13 expects exactly one). The API names the synced list
  `My New List`; the QA sheet's "My new list" is stale, and list cards are
  matched case-sensitively. The last test
  logs the shared session out, so `afterAll` sweeps leftovers with a fresh
  login.
- Sort after adding a location: every located search in the checklist (text
  and taxonomy) expects "Nearest First"; only hybrid keeps "Most Relevant"
  (`getSortOption`).
- Where the sheet's wording no longer matches the app, the test asserts the
  current behaviour and says why in a comment (e.g. "Login" after logging out
  goes straight to Keycloak instead of a "Sign in required" dialog; "Site Area
  Served" is free text such as "Southern St. Louis counties", so it is matched
  on "St. Louis").
- New-tab links (websites, the UDALSA PDF, print) are checked on the network
  (the new tab's navigation request), not `popup.url()`. Headless Chromium has
  no PDF viewer, so a tab opened onto a PDF keeps an empty URL.
- Run: `npm run test:e2e:mboa-qa-checklist` (against stg-mboa by default via
  `E2E_TENANT_KEY=MBOA`).
  CI runs it in every tenant cell of the e2e workflow; it skips everywhere
  but MBOA.

## Payload CMS admin (`e2e/cms/`, project `cms`)

Covers the Payload admin per role, not a tenant's public site. **Dev CMS
only, never production**, so customers never see test-account activity.

- Which tenants run it: those with `cmsBaseUrl` in `e2e/fixtures/tenants.ts`
  (WA today, on `https://dev-cms.c211.io`). Set it on one tenant per CMS
  deployment: the super-admin tests run in that tenant's cell. The field has
  only a `dev` key, and `getCmsBaseUrlForCurrentTenant()` returns nothing
  outside `dev`, so every other cell skips.
- Accounts (Payload users on the dev CMS, not Keycloak):
  `test-cms-admin-dev@c211.io` (super-admin, no tenants) and
  `test-cms-<tenant>-dev@c211.io` (tenant-admin on that one tenant, e.g.
  `test-cms-wa-dev@c211.io`). Both share the `TEST_CMS_PASSWORD` secret;
  without it the spec skips.
- Read-only: tests log in through `POST /api/users/login` (no IdP chain, so
  per test is cheap) and navigate; they never save.
- `admin-navigation.spec.ts`: the tenant-admin's Settings opens its own tenant
  Settings (from the sidebar, the list URL and a direct link), and every
  sidebar link opens its own page instead of bouncing to the Analytics
  dashboard; the super-admin gets the same checks. Below Payload's wide
  breakpoint the sidebar starts closed, so `clickCmsNavLink` opens it first,
  and `gotoCms` waits for `nav--nav-hydrated` because the toggle is not
  rendered before hydration.
- One worker: parallel logins of the same user deadlock the CMS's
  4-connection Postgres pool.
- Local run against a dev server holding the same accounts:
  `E2E_TENANT_KEY=WA E2E_CMS_BASE_URL=http://localhost:3000 TEST_CMS_PASSWORD=… npm run test:e2e:cms`.
  A dev server stuck on Drizzle's interactive schema-push prompt (local DB
  schema behind the checked-out branch) hangs every Payload request, logins
  included.

## Known risks (documented, not fixed here)

- **Data-dependent tests silently skip**: several tests call
  `test.skip(total <= 10, ...)` (or similar) when the tenant's seeded data is
  too thin to exercise the scenario (pagination, multi-filter persistence,
  taxonomy suggestions). These pass green while testing nothing on
  data-poor environments. No seed-data/fixture strategy exists yet — deciding
  one is a separate piece of work, not a helper refactor.
- **Favorites list-detail URL regex** (`FAVORITES_LIST_URL_RE` in
  `helpers/favorites.ts`) is intentionally permissive (`{24,36}` hex chars)
  because the canonical list-id format from the Norse API wasn't confirmed
  against a live run at the time of writing. Tighten it once confirmed.
- `favorites.spec.ts`'s "add a resource to the favorite list from search
  results" test has a commented-out `waitForFavoriteOnListPage` assertion
  (search `// await waitForFavoriteOnListPage`) — left as-is because the
  reason it was disabled wasn't clear from context; don't silently re-enable
  without confirming why it was skipped.
- `beforeEach(async ({ page }) => { await goHome(page); })` is repeated
  verbatim across most spec files. This was considered for extraction into a
  custom fixture and intentionally rejected: it's already a single call to a
  well-named helper, and a fixture would trade that one line for an import-time
  indirection with no real duplication removed. Leave it as an explicit
  one-liner.

## Every project runs in CI

The Run E2E Test workflow runs each project of `playwright.config.ts`, or
`projects-outside-ci.ts` lists it with the reason. `tests/e2e-projects-in-ci.test.ts`
(`npm run test:unit`, part of the pull request check) fails when a project is in
neither. A new `v2-*` project needs no edit; any other new project needs one.

## Secrets in reports

The reports that CI uploads are public. Playwright writes typed passwords into
step titles, error text and traces, and request headers and bodies into traces
and API errors. `scripts/scrub-report-secrets.py` masks them in both report
folders before the upload, and nothing is uploaded unless it passed. It reads
every environment variable whose name ends in `PASSWORD`, `TOKEN` or `SECRET`,
so give a new secret such a name. A new upload of test output needs the same
step. It does not read pictures or video (a password field shows dots there),
and it does not know session tokens that a sign-in creates.

## Running tests

- `npm run test:e2e` — full suite (all projects, Desktop Chrome only).
- `npm run test:e2e:<project>` — one project (`accessibility`, `favorites`,
  `translations`, `search-geocode`, `area-search`, `search-taxonomy`, `share-link`,
  `resource-direct-link`, `organization`, `mboa-qa-checklist`, `map-pins`,
  `guides`, `cms`).
- Requires a running app server; `baseURL` defaults to `http://localhost:3000`
  when no tenant/env is selected, otherwise it is derived from
  `e2e/fixtures/tenants.ts`. Override with `E2E_BASE_URL` at any time.
- Favorites (authenticated) specs skip automatically unless
  `TEST_USER_PASSWORD` is set — `TEST_USER_EMAIL` can be omitted when
  `E2E_TENANT_KEY`/`E2E_TENANT_ENV` are set, since it is derived from the
  fixture.
- All `E2E_*_TIMEOUT_MS` env vars in `timeouts.ts` are overridable per-run —
  use them to debug flakiness on a slow environment before assuming a bug.

## v2 search API tests

`search-v2-api.spec.ts` (project `v2-api`) calls `/api/v2-search` on the dev
sites whose `version2Enabled.dev` is on (`v2ApiSitesOn` in `fixtures/tenants.ts`). No browser. It runs
in the `Run E2E Test` workflow: each cell checks only its own site
(`E2E_TENANT_KEY`), and v1 sites and prod cells have no v2 API tests. Without
`E2E_TENANT_KEY` it checks every listed site. A listed site that answers 404 or
an empty body fails; nothing skips.
Every request carries the bypass header (`siteFetch`, see "Arcjet bot
protection"), so a local run against dev needs `ARCJET_E2E_BYPASS_TOKEN` or
`E2E_DEV_ACCESS_GATE=0`.
Each site lists its places (towns, ZIPs, areas, points, far pairs); a check runs
once per place, and a site runs its checks one at a time (a check may send a few
searches at once). The first place of each
list must pass on dev, because the alarm run uses it. Distances come from each
result's own map point, and town and area outlines from `/api/region-area`.

Each site also lists `typed` places (a ZIP and a town, alone and with a need),
`misspelled` towns and `notPlaces` (words that must not set an area). A break
may set `given`: the reply a fixed product would send, so that a check that is
a known failure today still shows that it can pass and fail.

A test that is red because of the product is listed with its reason in
`v2-api/known-failures.ts` with the assertion it breaks, and marked `test.fail`.
It turns red when the product is fixed (then remove the entry) and when it fails
any other way, such as a 404. A known failure counts only when a control
search (`food`, no place) still returns results, so an outage turns it red.
An entry with `unstable: true` is for a fault that comes and goes: a pass and
its listed failure are both green, and any other failure is red. Use it only
after the same code both passed and failed the check.
Never loosen or skip a check.

Two dev index copies can order equal results differently, and a new pair of
coordinates can move a search to the other copy. So a check that compares two
searches uses many points and allows 2 of the top 10 to differ
(`SAME_RESULTS`). A point that changes 2 results or fewer in only some town
searches is inside that noise: the town-versus-point check cannot see it.

`search-v2-api-alarm.spec.ts` (project `alarm-v2-api`) runs the same checks
through a local proxy that breaks one thing at a time, and proves that a check
fails at the intended assertion. No workflow runs it; run it by hand
after you change a check. Every check needs a break in `v2-api/break-proxy.ts`:
the test `every v2 check has a break` in the `v2-api` project fails otherwise.

```bash
E2E_TENANT_KEY=WA npx playwright test --project=v2-api
npx playwright test --project=alarm-v2-api
```
