import { baseURL } from '../playwright.config';
import { expect, isV2SearchEnabled, LOCALE, test } from './helpers';
import { UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * Walk notes 12-09 (3): the holiday alert layout, the taller sheet text box,
 * no location control before the location question, and focus in the tap.
 * Skips on sites that run v1 search and on tenants without a home alert.
 */

test.skip(!isV2SearchEnabled(), 'This site runs v1 search');

function pageUrl(path: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  return new URL(`${LOCALE}/${path}`, base).href;
}

const LONG_ALERT =
  'Holiday Programs: our offices and several partner food banks change their hours during the winter holidays, so please check the schedule before you travel.';

async function openHome(page: import('@playwright/test').Page) {
  await page.goto(pageUrl(''), { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('search-trigger')).toBeVisible({
    timeout: UI_SHELL_TIMEOUT_MS,
  });
}

async function firstAlert(page: import('@playwright/test').Page) {
  const alert = page
    .getByRole('alert')
    .filter({ has: page.locator('p') })
    .first();
  test.skip(
    !(await alert
      .waitFor({ timeout: UI_SHELL_TIMEOUT_MS })
      .then(() => true)
      .catch(() => false)),
    'tenant has no home alert',
  );
  return alert;
}

for (const width of [390, 1280]) {
  test.describe(`v2 sheet 12-09 at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });

    test('(a) a long alert keeps icon and text side by side and a readable width', async ({
      page,
    }) => {
      await openHome(page);
      const alert = await firstAlert(page);
      await alert.locator('p').evaluate((node, text) => {
        node.textContent = text;
      }, LONG_ALERT);
      const box = await alert.boundingBox();
      const icon = await alert.locator('svg').first().boundingBox();
      const text = await alert.locator('p').boundingBox();
      expect(box && icon && text).toBeTruthy();
      expect(icon!.x + icon!.width).toBeLessThanOrEqual(text!.x + 1);
      expect(box!.width).toBeLessThanOrEqual(width <= 640 ? width : 800);
      if (width <= 640) expect(box!.width).toBeGreaterThanOrEqual(width - 40);
      const textAlign = await alert
        .locator('p')
        .evaluate((node) => getComputedStyle(node).textAlign);
      expect(['start', 'left']).toContain(textAlign);
    });

    test('(a2) each alert fits its text, at most the page width', async ({
      page,
    }) => {
      await openHome(page);
      const first = await firstAlert(page);
      await first.evaluate((node) => {
        const row = node.parentElement!;
        const copy = row.cloneNode(true) as HTMLElement;
        copy.querySelector('p')!.textContent = 'Holiday Programs: new hours';
        row.parentElement!.appendChild(copy);
      });
      // Lucas d2612-1812: alerts need not share one width. Each alert is as
      // wide as its text needs and at most as wide as the page.
      const fits = await page
        .getByRole('alert')
        .filter({ has: page.locator('p') })
        .evaluateAll((nodes) =>
          nodes.map((node) => {
            const box = node.getBoundingClientRect();
            const text = node.querySelector('p')!.getBoundingClientRect();
            return {
              holdsText:
                box.left <= text.left + 1 && box.right >= text.right - 1,
              withinPage: box.width <= document.documentElement.clientWidth,
            };
          }),
        );
      expect(fits.length).toBeGreaterThan(1);
      for (const fit of fits) {
        expect(fit.holdsText, 'the alert holds its text').toBe(true);
        expect(fit.withinPage, 'the alert fits the page').toBe(true);
      }
    });

    test('(a3) a short alert stays one compact block', async ({ page }) => {
      await openHome(page);
      const alert = await firstAlert(page);
      const box = await alert.boundingBox();
      expect(box!.height).toBeLessThanOrEqual(width <= 640 ? 110 : 80);
    });
  });
}

test.describe('v2 sheet 12-09 mobile sheet', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test('(b) the sheet text box is tall', async ({ page }) => {
    await openHome(page);
    const input = page.locator('textarea').first();
    await expect(async () => {
      await page.getByTestId('search-trigger').tap();
      await expect(input).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
    const box = await input.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(140);
  });

  test('(d) the tap puts focus in a text field in the same task', async ({
    page,
  }) => {
    await openHome(page);
    await expect(page.getByTestId('search-trigger')).toBeEnabled();
    await page.waitForLoadState('load');
    const during = await page.evaluate(() => {
      document
        .querySelector<HTMLElement>('[data-testid=search-trigger]')!
        .click();
      const active = document.activeElement;
      return {
        tag: active?.tagName ?? '',
        type: (active as HTMLInputElement)?.type ?? '',
      };
    });
    expect(['INPUT', 'TEXTAREA']).toContain(during.tag);
    const sheetInput = page.locator('textarea').first();
    await expect(sheetInput).toBeFocused({ timeout: UI_SHELL_TIMEOUT_MS });
    await expect(page.locator('[data-focus-proxy]')).toHaveCount(0);
  });
});

for (const width of [390, 1280]) {
  test(`(c) the home search has no location control at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await openHome(page);
    const labels = await page.locator('button, a').evaluateAll((nodes) =>
      nodes
        .filter((node) => node.getClientRects().length > 0)
        .map(
          (node) => node.getAttribute('aria-label') ?? node.textContent ?? '',
        )
        .filter((label) =>
          /add (my|a|your) location|use my location/i.test(label),
        ),
    );
    expect(labels).toEqual([]);
  });
}
