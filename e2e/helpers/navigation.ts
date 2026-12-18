import { type Locator, type Page, expect } from '@playwright/test';

import { baseURL } from '../../playwright.config';
import {
  AUTH_NAV_TIMEOUT_MS,
  PAGE_LOAD_TIMEOUT_MS,
  SEARCH_NAV_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
} from '../timeouts';
import { toSingleRegexLiteral } from './url';

export const LOCALE = 'en';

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

/**
 * Below the desktop width the header's links sit in the navigation sheet:
 * opens it when `target` is not visible yet. A page without the sheet is left
 * as it is.
 */
export async function openNavigationMenuIfHidden(page: Page, target: Locator) {
  const toggle = page.getByRole('button', { name: 'Toggle navigation menu' });
  if ((await target.isVisible()) || !(await toggle.isVisible())) return;
  await toggle.click();
}

export async function expectAuthenticatedShell(page: Page) {
  await goHome(page);

  const favoritesButton = page.locator('[data-testid="favorites-btn"]:visible');
  const logoutButton = page.getByRole('button', { name: /log out/i });
  await openNavigationMenuIfHidden(page, logoutButton);
  await expect(favoritesButton).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });

  await expect(logoutButton).toBeVisible({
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
