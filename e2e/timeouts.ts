import { type Locator, expect } from '@playwright/test';

const parseEnvMs = (value: string | undefined, fallback: number): number => {
  if (value == null || value === '') return fallback;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

function firstDefinedEnv(
  a: string | undefined,
  b: string | undefined,
): string | undefined {
  if (a != null && a !== '') return a;
  if (b != null && b !== '') return b;
  return undefined;
}

/**
 * Per **single** action: search submit → `search?` URL, pagination, language
 * path change, return from auth, etc. (Typical 5–10s in prod; default cap 20s so
 * failures point at the step, not a stacked global limit.)
 *
 * @see E2E_SEARCH_NAV_TIMEOUT_MS — legacy: E2E_NAV_TIMEOUT_MS
 */
export const SEARCH_NAV_TIMEOUT_MS = parseEnvMs(
  firstDefinedEnv(
    process.env.E2E_SEARCH_NAV_TIMEOUT_MS,
    process.env.E2E_NAV_TIMEOUT_MS,
  ),
  40_000,
);

/**
 * One full navigation: `page.goto`, or waiting for a route to settle.
 * First hit on a cold Next dev server or CI can exceed 20s before
 * `domcontentloaded` — keep this in line with E2E_PAGE_LOAD_TIMEOUT_MS in CI.
 *
 * @see E2E_PAGE_LOAD_TIMEOUT_MS
 */
export const PAGE_LOAD_TIMEOUT_MS = parseEnvMs(
  process.env.E2E_PAGE_LOAD_TIMEOUT_MS,
  40_000,
);

/**
 * Result shell, filter panel, dialogs, and other large visible regions.
 *
 * @see E2E_UI_SHELL_TIMEOUT_MS
 */
export const UI_SHELL_TIMEOUT_MS = parseEnvMs(
  process.env.E2E_UI_SHELL_TIMEOUT_MS,
  20_000,
);

/**
 * Autocomplete listbox, small overlays in the search dialog.
 *
 * @see E2E_AUTOCOMPLETE_TIMEOUT_MS
 */
export const AUTOCOMPLETE_TIMEOUT_MS = parseEnvMs(
  process.env.E2E_AUTOCOMPLETE_TIMEOUT_MS,
  10_000,
);

/**
 * Focus moves (dialog open → input focused, Tab to clear button, etc.).
 * Shorter than UI_SHELL; use for `toBeFocused` and short focus races.
 *
 * @see E2E_FOCUS_TIMEOUT_MS
 */
export const FOCUS_TIMEOUT_MS = parseEnvMs(
  process.env.E2E_FOCUS_TIMEOUT_MS,
  5_000,
);

/**
 * Short settle after keyboard navigation when asserting no async UI change
 * (e.g. arrow keys through autocomplete). Not a "failure" cap — keeps tests
 * deterministic on slow machines.
 *
 * @see E2E_KEYBOARD_UI_STABILITY_MS
 */
export const KEYBOARD_UI_STABILITY_MS = parseEnvMs(
  process.env.E2E_KEYBOARD_UI_STABILITY_MS,
  300,
);

/**
 * Async UI work kicked off by an action: debounced searches, client-side
 * mutations followed by list refreshes, toast-backed server actions, etc.
 * Prefer waiting on visible UI completion signals within this budget instead of
 * using fixed `waitForTimeout(...)` sleeps.
 *
 * @see E2E_ASYNC_UI_TIMEOUT_MS
 */
export const ASYNC_UI_TIMEOUT_MS = parseEnvMs(
  process.env.E2E_ASYNC_UI_TIMEOUT_MS,
  15_000,
);

/**
 * The search map's "Loading all locations…" row: every result's pin (up to
 * 10,000) must arrive within this budget after the results page renders
 * (`GET /api/search-pins`, see docs/map-pins.md).
 *
 * @see E2E_MAP_PINS_LOAD_TIMEOUT_MS
 */
export const MAP_PINS_LOAD_TIMEOUT_MS = parseEnvMs(
  process.env.E2E_MAP_PINS_LOAD_TIMEOUT_MS,
  10_000,
);

/**
 * Wheel-zooming the search map from a whole state (around zoom 5) to city
 * level (zoom 10), where shared addresses show their counts: several wheel
 * steps, each waiting for the map to settle, tiles included.
 *
 * @see E2E_MAP_ZOOM_TO_CITY_TIMEOUT_MS
 */
export const MAP_ZOOM_TO_CITY_TIMEOUT_MS = parseEnvMs(
  process.env.E2E_MAP_ZOOM_TO_CITY_TIMEOUT_MS,
  30_000,
);

/**
 * Making a printable guide: the guide dialog's server action runs every
 * section's searches in Norse-API, then the browser renders the PDF. A few
 * seconds uncached; ready-made guides come from the cache (docs/guides.md).
 *
 * @see E2E_GUIDE_MAKE_TIMEOUT_MS
 */
export const GUIDE_MAKE_TIMEOUT_MS = parseEnvMs(
  process.env.E2E_GUIDE_MAKE_TIMEOUT_MS,
  60_000,
);

/**
 * Cross-page favorites propagation after add/remove mutations. The write has
 * succeeded once the toast appears, but the server-rendered `/favorites/:id`
 * page may require one or more reloads before it reflects the new state.
 *
 * @see E2E_FAVORITES_PERSISTENCE_TIMEOUT_MS
 */
export const FAVORITES_PERSISTENCE_TIMEOUT_MS = parseEnvMs(
  process.env.E2E_FAVORITES_PERSISTENCE_TIMEOUT_MS,
  30_000,
);

/**
 * Short existence probe: "is this element present right now?" checks that
 * should fail fast rather than wait a full UI-shell budget (e.g. looping over
 * cleanup cards that may or may not exist).
 *
 * @see E2E_PRESENCE_PROBE_TIMEOUT_MS
 */
export const PRESENCE_PROBE_TIMEOUT_MS = parseEnvMs(
  process.env.E2E_PRESENCE_PROBE_TIMEOUT_MS,
  3_000,
);

/**
 * Playwright `expect` (default) and `actionTimeout` (clicks, fill, type).
 * Keep aligned with `UI_SHELL` / `SEARCH_NAV` for one logical “step”.
 *
 * @see E2E_DEFAULT_ACTION_TIMEOUT_MS
 */
export const DEFAULT_ACTION_TIMEOUT_MS = parseEnvMs(
  process.env.E2E_DEFAULT_ACTION_TIMEOUT_MS,
  20_000,
);

/**
 * Keycloak / IdP redirect chains (slower, out of our control).
 *
 * @see E2E_AUTH_NAV_TIMEOUT_MS
 */
export const AUTH_NAV_TIMEOUT_MS = parseEnvMs(
  process.env.E2E_AUTH_NAV_TIMEOUT_MS,
  30_000,
);

/**
 * After an access token's `exp`, how long the app may take to notice that the
 * refresh failed and flag its session (`error` on `/api/auth/session`). The
 * wait before that comes from the token itself, so it follows the realm's
 * access token lifespan.
 *
 * @see E2E_ACCESS_TOKEN_EXPIRY_MARGIN_MS
 */
export const ACCESS_TOKEN_EXPIRY_MARGIN_MS = parseEnvMs(
  process.env.E2E_ACCESS_TOKEN_EXPIRY_MARGIN_MS,
  60_000,
);

/**
 * How often to read `/api/auth/session` while waiting for an access token to
 * expire: each read past `exp` costs the app a refresh call to Keycloak.
 *
 * @see E2E_SESSION_EXPIRY_POLL_INTERVAL_MS
 */
export const SESSION_EXPIRY_POLL_INTERVAL_MS = parseEnvMs(
  process.env.E2E_SESSION_EXPIRY_POLL_INTERVAL_MS,
  10_000,
);

/**
 * Longest access token lifespan the expired-sign-in test will wait out. A
 * realm with longer tokens skips that test instead of holding the run.
 *
 * @see E2E_SESSION_EXPIRY_MAX_WAIT_MS
 */
export const SESSION_EXPIRY_MAX_WAIT_MS = parseEnvMs(
  process.env.E2E_SESSION_EXPIRY_MAX_WAIT_MS,
  15 * 60_000,
);

/**
 * Longest wait for an Analytics V2 browser event to leave the page: the page
 * queue sends a batch 5 s after its first event (`FLUSH_INTERVAL_MS` in
 * browser-events.ts), plus the request.
 *
 * @see E2E_BROWSER_EVENT_TIMEOUT_MS
 */
export const BROWSER_EVENT_TIMEOUT_MS = parseEnvMs(
  process.env.E2E_BROWSER_EVENT_TIMEOUT_MS,
  15_000,
);

/**
 * Longest wait for an event that skips the page queue and leaves at once
 * (`sendBeacon` on safe exit). Must stay under the queue's 5 s, or the check
 * could not tell the two apart.
 *
 * @see E2E_BROWSER_EVENT_AT_ONCE_TIMEOUT_MS
 */
export const BROWSER_EVENT_AT_ONCE_TIMEOUT_MS = parseEnvMs(
  process.env.E2E_BROWSER_EVENT_AT_ONCE_TIMEOUT_MS,
  3_000,
);

/**
 * Not a failure cap: how long to watch, after the expected browser event was
 * sent, that the same action does not send it again.
 *
 * @see E2E_BROWSER_EVENT_REPEAT_WAIT_MS
 */
export const BROWSER_EVENT_REPEAT_WAIT_MS = parseEnvMs(
  process.env.E2E_BROWSER_EVENT_REPEAT_WAIT_MS,
  500,
);

/**
 * Not a failure cap: how long to watch that a page sends no browser event at
 * all. Must be longer than the page queue's 5 s.
 *
 * @see E2E_NO_BROWSER_EVENT_WAIT_MS
 */
export const NO_BROWSER_EVENT_WAIT_MS = parseEnvMs(
  process.env.E2E_NO_BROWSER_EVENT_WAIT_MS,
  7_000,
);

/**
 * Longest wait for the analytics writer to store a queued event in the
 * analytics DB.
 *
 * @see E2E_STORED_EVENT_TIMEOUT_MS
 */
export const STORED_EVENT_TIMEOUT_MS = parseEnvMs(
  process.env.E2E_STORED_EVENT_TIMEOUT_MS,
  30_000,
);

/**
 * Not a failure cap: how long to watch, after the expected rows are stored,
 * that the same action is not stored again.
 *
 * @see E2E_STORED_EVENT_REPEAT_WAIT_MS
 */
export const STORED_EVENT_REPEAT_WAIT_MS = parseEnvMs(
  process.env.E2E_STORED_EVENT_REPEAT_WAIT_MS,
  3_000,
);

/**
 * How long an optional, config- or CMS-driven control may take to render
 * after the page shell before a test treats it as absent.
 *
 * @see E2E_OPTIONAL_CONTROL_TIMEOUT_MS
 */
export const OPTIONAL_CONTROL_TIMEOUT_MS = parseEnvMs(
  process.env.E2E_OPTIONAL_CONTROL_TIMEOUT_MS,
  5_000,
);

/**
 * Playwright per-test ceiling only: must exceed (number of steps × per-action
 * timeouts) in the longest test. Per-step waits use SEARCH_NAV / PAGE_LOAD /
 * UI_SHELL, not this value.
 *
 * @see E2E_TEST_TIMEOUT_MS in playwright.config.ts
 */
export const TEST_TIMEOUT_MS = parseEnvMs(
  process.env.E2E_TEST_TIMEOUT_MS,
  300_000,
);

/**
 * Poll a locator until it becomes visible. Use after async UI work that may
 * finish at variable speeds across local runs and CI.
 */
export async function expectVisibleEventually(
  locator: Locator,
  options?: { timeout?: number },
) {
  await expect
    .poll(async () => locator.isVisible().catch(() => false), {
      timeout: options?.timeout ?? ASYNC_UI_TIMEOUT_MS,
      intervals: [100, 250, 500, 1_000],
    })
    .toBe(true);
}
