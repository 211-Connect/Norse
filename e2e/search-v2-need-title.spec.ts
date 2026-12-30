import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** A need search has no typed words: its title is the need's name. */

const tenant = getCurrentTenant();

for (const width of [390, 1280]) {
  test(`at ${width} a need search is titled with the need name`, async ({
    page,
  }) => {
    test.skip(!tenant.areaSearch, 'v2 tenants only');
    await page.setViewportSize({ width, height: 900 });
    const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
    const url = new URL(`${LOCALE}/search`, base);
    url.searchParams.set('needs', 'N-HOU-02');
    url.searchParams.set('location', 'Tacoma');
    url.searchParams.set('coords', '-122.4443,47.2529');
    const answered = page.waitForResponse((response) =>
      response.url().includes('/search'),
    );
    await page.goto(url.href);
    await answered;
    if (width < 768) {
      await expect(page.getByRole('combobox', { name: 'Matches' })).toBeVisible(
        {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        },
      );
      await page
        .getByRole('button', { name: 'Toggle navigation menu' })
        .click();
    }

    const share = page
      .getByRole('button', { name: /^Share / })
      .filter({ visible: true })
      .first();
    await expect(share).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(share).not.toHaveAccessibleName('Share No query provided');
    await expect(share).toHaveAccessibleName(/Share .*(rent|hous|home)/i);
  });
}
