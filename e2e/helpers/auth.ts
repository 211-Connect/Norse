import { type Page, expect } from '@playwright/test';

import { baseURL } from '../../playwright.config';
import { getTestEmailForCurrentTenant } from '../fixtures/tenants';
import { AUTH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from '../timeouts';
import { isVisible } from './internal';
import {
  expectAuthenticatedShell,
  goHome,
  openNavigationMenuIfHidden,
} from './navigation';

function isAuthHost(urlString: string): boolean {
  try {
    const parsed = new URL(urlString);
    const host = parsed.hostname.toLowerCase();
    return host === 'auth.c211.io' || host.includes('keycloak');
  } catch {
    return false;
  }
}

export async function loginViaKeycloak(page: Page) {
  await goHome(page);

  const logoutButton = page.getByRole('button', { name: /log out/i });
  const headerSignInButton = page.locator(
    '[data-testid="header-sign-in-btn"]:visible',
  );

  // The header can render in a loading state after goto. Wait for one of the
  // auth-specific states instead of relying on an immediate isVisible probe,
  // which can race with hydration.
  await openNavigationMenuIfHidden(page, headerSignInButton.or(logoutButton));
  await expect(headerSignInButton.or(logoutButton)).toBeVisible({
    timeout: UI_SHELL_TIMEOUT_MS,
  });

  if (await isVisible(logoutButton)) {
    return;
  }

  await headerSignInButton.click();

  await page
    .waitForURL(/auth\.c211\.io|keycloak/i, { timeout: AUTH_NAV_TIMEOUT_MS })
    .catch(() => null);
  await page.waitForLoadState('domcontentloaded', {
    timeout: AUTH_NAV_TIMEOUT_MS,
  });

  if (isAuthHost(page.url())) {
    await submitKeycloakCredentials(page);
  }

  await expectAuthenticatedShell(page);
}

/** Asserts the browser is on the Keycloak sign-in form (not auto-signed-in). */
export async function expectKeycloakSignInForm(page: Page) {
  await expect
    .poll(() => isAuthHost(page.url()), { timeout: AUTH_NAV_TIMEOUT_MS })
    .toBe(true);
  await expect(
    page.locator('input[name="username"], #username').first(),
  ).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
}

/**
 * On the Keycloak sign-in form: fills the test account's credentials, submits
 * and waits for the redirect back to the app. Does not navigate afterwards, so
 * callers can assert on the page the app lands on (e.g. a post-login toast).
 */
export async function submitKeycloakCredentials(page: Page) {
  const identity =
    process.env.TEST_USER_EMAIL || getTestEmailForCurrentTenant();
  const password = process.env.TEST_USER_PASSWORD || 'test-password';

  const identityInput = page
    .locator('input[name="username"], #username')
    .first();
  await identityInput.waitFor({
    state: 'visible',
    timeout: UI_SHELL_TIMEOUT_MS,
  });
  await identityInput.fill(identity);

  const passwordInput = page
    .locator('input[name="password"], #password, input[type="password"]')
    .first();
  await passwordInput.waitFor({
    state: 'visible',
    timeout: UI_SHELL_TIMEOUT_MS,
  });
  await passwordInput.fill(password);

  await Promise.all([
    page.waitForURL((url) => !isAuthHost(url.href), {
      timeout: AUTH_NAV_TIMEOUT_MS,
      waitUntil: 'domcontentloaded',
    }),
    page.locator('#kc-login').click(),
  ]);

  await leaveDevAccessGate(page);
}

/**
 * Keycloak's redirect back to the app starts from a request to the IdP host,
 * which the e2e bypass route does not touch (it only adds the header to the
 * tenant's own origin, and Playwright does not route the redirects that
 * follow), so on a dev host the dev access gate stops it at
 * `<base>/dev-access/?redirect=<path>` (docs/dev-access-gate.md). The
 * session cookie is already set by then: opening the `redirect` target as a
 * new navigation (which does carry the bypass) lands where a visitor would.
 * The target has no base path, so it is put back from the gate's own URL.
 */
async function leaveDevAccessGate(page: Page) {
  const gateUrl = new URL(page.url());
  const gate = /^(.*)\/dev-access\/?$/.exec(gateUrl.pathname);
  if (!gate) return;

  const basePath = gate[1];
  const target = gateUrl.searchParams.get('redirect') || '/';
  await page.goto(new URL(`${basePath}${target}`, gateUrl.origin).href, {
    waitUntil: 'domcontentloaded',
  });
}

/** The fields of NextAuth's `/api/auth/session` the specs read. */
export type AppSession = {
  accessToken?: string;
  error?: string | null;
  user?: { id?: string };
};

/**
 * Reads the app's NextAuth session from inside the page, so the request
 * carries the page's cookies (and the Arcjet bypass route) and any refreshed
 * session cookie lands back in the browser. The page must be on the app.
 */
export async function readAppSession(page: Page): Promise<AppSession> {
  const sessionUrl = new URL(
    'api/auth/session',
    `${baseURL.replace(/\/+$/, '')}/`,
  ).href;
  return page.evaluate(async (url) => {
    const response = await fetch(url, { cache: 'no-store' });
    return response.json();
  }, sessionUrl);
}

/** The `iss` and `exp` (seconds) claims of a JWT, without verifying it. */
export function readJwtClaims(jwt: string): { iss: string; exp: number } {
  const payload = jwt.split('.')[1] ?? '';
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
}

/**
 * Ends the browser's Keycloak SSO session at `issuer` (the realm URL, the
 * access token's `iss`) without touching the app's own session cookie. The
 * app's refresh token dies with it, so once the access token expires the
 * app's session carries `error` (`RefreshTokenExpired`), as it does for a
 * visitor who signed in days ago.
 */
export async function endKeycloakSession(page: Page, issuer: string) {
  await page.goto(`${issuer}/protocol/openid-connect/logout`, {
    waitUntil: 'domcontentloaded',
    timeout: AUTH_NAV_TIMEOUT_MS,
  });
  // Keycloak asks "Do you want to log out?" when no id_token_hint is sent.
  const confirm = page.locator('#kc-logout');
  await confirm.waitFor({ state: 'visible', timeout: UI_SHELL_TIMEOUT_MS });
  await confirm.click();
  await page.waitForLoadState('domcontentloaded', {
    timeout: AUTH_NAV_TIMEOUT_MS,
  });
}
