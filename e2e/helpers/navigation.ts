import { type Locator, type Page, expect } from '@playwright/test';

import { baseURL } from '../../playwright.config';
import {
  AUTH_NAV_TIMEOUT_MS,
  PAGE_LOAD_TIMEOUT_MS,
  PRESENCE_PROBE_TIMEOUT_MS,
  SEARCH_NAV_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
} from '../timeouts';
import { isV2SearchEnabled } from './live-config';
import { toSingleRegexLiteral } from './url';

export const LOCALE = 'en';

const HEADER_DESKTOP_MIN_WIDTH = 1280;

/**
 * Wait for the page to fully stabilize after navigation or state changes.
 * Waits for network idle and ensures the toploader is hidden.
 */
export async function waitForPageStabilized(page: Page) {
  await page.waitForLoadState('networkidle', {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await page
    .getByTestId('toploader-bar')
    .waitFor({ state: 'hidden', timeout: UI_SHELL_TIMEOUT_MS })
    .catch(() => null);
}

export async function goHome(page: Page) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(LOCALE, base).href;
  // Wait for the full document 'load' event (not just DOMContentLoaded) so
  // the app's React bundles have a chance to load and hydrate before we start
  // clicking. Dev environments with heavy third-party scripts still complete
  // 'load'; they just never reach 'networkidle'.
  await page.goto(url, {
    timeout: PAGE_LOAD_TIMEOUT_MS,
    waitUntil: 'load',
  });
  // Hydration/translation timing can be slower on dev deployments, so assert
  // on the global header shell instead of a blanket networkidle. The header
  // itself is always rendered; individual nav items (e.g. favorites-btn) may
  // be hidden inside the mobile sheet on narrow viewports.
  await page.locator('#app-header').waitFor({
    state: 'visible',
    timeout: UI_SHELL_TIMEOUT_MS,
  });
}

export async function expectAuthenticatedShell(page: Page) {
  await goHome(page);

  const favoritesButton = page.getByTestId('favorites-btn');
  await expect(favoritesButton).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });

  await expect(page.getByRole('button', { name: /log out/i })).toBeVisible({
    timeout: AUTH_NAV_TIMEOUT_MS,
  });
}

/** Clicks the header's "Home" link and waits for the home page shell. */
export async function clickHeaderHome(page: Page) {
  await page
    .locator('#app-header')
    .getByRole('link', { name: 'Home', exact: true })
    .click();
  await expectOnHomePage(page);
}

/**
 * Asserts the browser is on the tenant home page (base path, optionally with
 * a locale segment) with the guided-search topics rendered.
 */
export async function expectOnHomePage(page: Page) {
  const basePath = new URL(baseURL).pathname.replace(/\/+$/, '');
  await expect(page).toHaveURL(
    (u) =>
      new RegExp(
        `^${toSingleRegexLiteral(basePath)}(?:/[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,4})?)?/?$`,
      ).test(u.pathname),
    { timeout: SEARCH_NAV_TIMEOUT_MS },
  );
  await expect(page.locator('.categories')).toBeVisible({
    timeout: UI_SHELL_TIMEOUT_MS,
  });
}

/**
 * The quick exit a visitor can press at the current width: the header link on
 * a computer, the floating button on a v2 phone, and on a v1 phone the link in
 * the header menu, which this opens.
 */
export async function quickExit(page: Page): Promise<Locator> {
  if (page.viewportSize()!.width >= HEADER_DESKTOP_MIN_WIDTH) {
    return page.locator('#app-header a[data-quick-exit]');
  }
  if (isV2SearchEnabled()) return page.getByTestId('quick-exit-floating');
  const menu = page.getByRole('dialog');
  await expect(async () => {
    if (!(await menu.isVisible())) {
      await page
        .getByRole('button', { name: 'Toggle navigation menu' })
        .click({ timeout: PRESENCE_PROBE_TIMEOUT_MS });
    }
    await expect(menu).toBeVisible({ timeout: PRESENCE_PROBE_TIMEOUT_MS });
  }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
  return menu.locator('a[data-quick-exit]');
}
