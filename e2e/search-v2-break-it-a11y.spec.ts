import { baseURL } from '../playwright.config';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

const PLACE = 'location=Seattle&coords=-122.3321,47.6062';

function url(path: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  return new URL(`${LOCALE}/${path}`, base).href;
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('the keyboard reaches the quick exit inside the question', async ({
      page,
    }) => {
      await page.goto(url(`search?query=housing&refine=1&${PLACE}`));
      const guide = page.getByTestId('search-dialog');
      test.skip(
        !(await guide
          .waitFor({ timeout: SEARCH_NAV_TIMEOUT_MS })
          .then(() => true)
          .catch(() => false)),
        'tenant has no v2 search',
      );
      await expect
        .poll(() => guide.evaluate((el) => el.contains(document.activeElement)))
        .toBe(true);
      const exit = page.getByTestId('guide-quick-exit');
      for (let i = 0; i < 3; i++) {
        await page.keyboard.press('Tab');
        if (await exit.evaluate((el) => el === document.activeElement)) break;
      }
      await expect(exit).toBeFocused();
      await expect(exit).toBeInViewport({ ratio: 1 });
    });

    test('topic links are at least 24px high', async ({ page }) => {
      await page.goto(url(`search?query=food&${PLACE}`));
      const link = page.locator('[data-search-result] a.rounded-md.border');
      await expect(link.first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      expect((await link.first().boundingBox())!.height).toBeGreaterThanOrEqual(
        24,
      );
    });
  });
}
