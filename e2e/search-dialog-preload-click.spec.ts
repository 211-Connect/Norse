import type { Route } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { expect, LOCALE, test } from './helpers';
import { PAGE_LOAD_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * On a slow connection the home page's HTML shows long before its JavaScript
 * runs. A click on the search trigger in that window used to do nothing. The
 * inline `PreloadClickScript` now records it, and the dialog opens once the
 * page hydrates.
 *
 * The test holds every Next.js JS chunk back, clicks, then lets them load.
 *
 * @see src/app/(app)/shared/components/search/preload-click/preload-click.ts
 * @see docs/search.md ("Clicks before the page has loaded")
 */
test.describe('Search trigger clicked before hydration', () => {
  for (const { name, trigger, focusedInput } of [
    {
      name: 'search trigger',
      trigger: 'search-trigger',
      focusedInput: '#search-input',
    },
    {
      name: 'add my location',
      trigger: 'add-my-location',
      focusedInput: '#location-input',
    },
  ] as const) {
    test(`opens the dialog once the page loads (${name})`, async ({ page }) => {
      const held: Route[] = [];
      let holding = true;
      await page.route('**/_next/static/chunks/**/*.js', (route) => {
        if (holding) held.push(route);
        else void route.continue();
      });

      const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
      await page.goto(new URL(LOCALE, base).href, {
        timeout: PAGE_LOAD_TIMEOUT_MS,
        waitUntil: 'commit',
      });

      const button =
        trigger === 'search-trigger'
          ? page.getByTestId('search-trigger').first()
          : page
              .getByRole('button', {
                name: /^(add my location|change location:)/i,
              })
              .first();
      await expect(button).toBeVisible({ timeout: PAGE_LOAD_TIMEOUT_MS });
      await expect
        .poll(() => held.length, { timeout: PAGE_LOAD_TIMEOUT_MS })
        .toBeGreaterThan(0);

      await button.click();
      await expect(button).toHaveAttribute('aria-busy', 'true');
      await expect(page.getByTestId('search-dialog')).toBeHidden();

      holding = false;
      await Promise.all(held.splice(0).map((route) => route.continue()));

      await expect(page.getByTestId('search-dialog')).toBeVisible({
        timeout: PAGE_LOAD_TIMEOUT_MS,
      });
      await expect(page.locator(focusedInput)).toBeVisible({
        timeout: UI_SHELL_TIMEOUT_MS,
      });
      await expect(button).not.toHaveAttribute('aria-busy');
    });
  }
});
