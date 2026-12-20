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

    test('home: the alert banner text and button pass text contrast', async ({
      page,
    }) => {
      await page.goto(url(''));
      const banner = page.getByRole('alert').first();
      test.skip(
        !(await banner
          .waitFor({ timeout: SEARCH_NAV_TIMEOUT_MS })
          .then(() => true)
          .catch(() => false)),
        'this site shows no alert banner on its home page',
      );
      const ratios = await page.evaluate(() => {
        const pixel = document.createElement('canvas').getContext('2d', {
          willReadFrequently: true,
        })!;
        const channels = (css: string) => {
          pixel.clearRect(0, 0, 1, 1);
          pixel.fillStyle = css;
          pixel.fillRect(0, 0, 1, 1);
          const [r, g, b, a] = pixel.getImageData(0, 0, 1, 1).data;
          return { r, g, b, a: a / 255 };
        };
        const luminance = ({
          r,
          g,
          b,
        }: {
          r: number;
          g: number;
          b: number;
        }) => {
          const [lr, lg, lb] = [r, g, b].map((value) => {
            const unit = value / 255;
            return unit <= 0.03928
              ? unit / 12.92
              : ((unit + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
        };
        const backgroundOf = (element: Element) => {
          for (
            let node: Element | null = element;
            node;
            node = node.parentElement
          ) {
            const colour = channels(getComputedStyle(node).backgroundColor);
            if (colour.a > 0.95) return colour;
          }
          return channels('#ffffff');
        };
        const alert = document.querySelector('[role="alert"]')!;
        const texts = [...alert.querySelectorAll('p, a')].filter((element) =>
          element.textContent?.trim(),
        );
        return texts.map((element) => {
          const front = luminance(channels(getComputedStyle(element).color));
          const back = luminance(backgroundOf(element));
          const ratio =
            (Math.max(front, back) + 0.05) / (Math.min(front, back) + 0.05);
          return { text: element.textContent!.trim(), ratio };
        });
      });
      expect(ratios.length, 'banner texts found').toBeGreaterThan(0);
      for (const { text, ratio } of ratios) {
        expect(ratio, `contrast of "${text}"`).toBeGreaterThanOrEqual(4.5);
      }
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
