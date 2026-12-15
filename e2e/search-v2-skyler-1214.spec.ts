import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** Skips for tenants without v2. */

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };
const RESULTS = {
  query: 'food and rent',
  coords: '-122.33,47.60',
  distance: '10',
};

async function open(page: Page, path: string, params: Record<string, string>) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/${path}`, base);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  await page.goto(url.href, { waitUntil: 'networkidle' });
}

const skipUnlessV2 = async (page: Page) =>
  test.skip(
    !(await page.getByTestId('search-inline-input').isVisible()),
    'tenant has no v2 search',
  );

for (const viewport of [DESKTOP, PHONE]) {
  test.describe(`v2 sign-off fixes at ${viewport.width}px`, () => {
    test.use({ viewport });
    test.setTimeout(120_000);

    test('a card follows the tenant card layout and states the distance once', async ({
      page,
    }) => {
      await open(page, 'search', RESULTS);
      await skipUnlessV2(page);
      const card = page
        .locator('[data-component-id="address"]')
        .filter({ visible: true, hasText: /\d\s*mi\b/ })
        .first()
        .locator('xpath=ancestor::*[@id][1]');
      const ids = await card
        .locator('[data-component-id]')
        .evaluateAll((items) =>
          items.map((item) => item.getAttribute('data-component-id')),
        );
      const fields = ['resourceName', 'address', 'phone', 'website'];
      expect(ids.filter((id) => fields.includes(id ?? ''))).toEqual(fields);
      await expect(card.locator('[data-component-id="address"]')).toContainText(
        /mi/,
      );
      await expect(
        card.locator('[data-component-id="actionButtons"]'),
      ).not.toContainText(/\d\s*mi\b/);
    });

    test('card buttons stack on a narrow card and keep their labels', async ({
      page,
    }) => {
      await open(page, 'search', RESULTS);
      await skipUnlessV2(page);
      const buttons = page
        .locator('[data-component-id="actionButtons"] .grid > *')
        .filter({ visible: true });
      await expect(buttons.first()).toBeVisible();
      const cells = await page
        .locator('[data-component-id="actionButtons"] .grid')
        .filter({ visible: true })
        .first()
        .evaluate((grid) =>
          [...grid.children].map((cell) => ({
            top: Math.round(cell.getBoundingClientRect().top),
            cut: [cell, ...cell.querySelectorAll('span')].some(
              (el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1,
            ),
          })),
        );
      expect(cells.length).toBeGreaterThan(2);
      expect(new Set(cells.map((cell) => cell.top)).size).toBe(
        viewport.width === PHONE.width ? 2 : 1,
      );
      expect(cells.filter((cell) => cell.cut)).toEqual([]);
    });

    test('a virtual card says Virtual once', async ({ page }) => {
      await open(page, 'search', { ...RESULTS, query: 'online counseling' });
      await skipUnlessV2(page);
      const cards = page
        .locator('[data-component-id="actionButtons"]')
        .filter({ visible: true })
        .locator('xpath=..');
      await expect(cards.first()).toBeVisible();
      const counts = await cards.evaluateAll((items) =>
        items.map(
          (card) =>
            [...card.querySelectorAll('*')].filter(
              (el) =>
                !el.children.length && el.textContent?.trim() === 'Virtual',
            ).length,
        ),
      );
      expect(Math.max(...counts)).toBe(1);
    });

    test('find: payoff line, back on the first question, Skip to results keeps the question', async ({
      page,
    }) => {
      await open(page, 'find', { query: 'food and rent' });
      const back = page.getByTestId('question-back');
      test.skip(!(await back.isVisible()), 'tenant has no v2 search');
      await expect(page.getByTestId('find-payoff')).toBeVisible();
      await expect(back).toBeEnabled();
      await back.click();
      await expect(page.getByTestId('landing-input')).toBeFocused();

      await open(page, 'find', { query: 'food and rent' });
      const results = page.getByTestId('guide-see-results');
      await expect(results).toHaveText('Skip to results');
      const heading = page.locator('#guide-question');
      test.skip(
        !(await heading.isVisible()),
        'the location step comes first for this tenant',
      );
      await expect(heading).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const asked = await heading.innerText();
      await results.click();
      await page.waitForURL(/\/search/, { timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(
        page
          .getByRole('heading', { name: asked })
          .filter({ visible: true })
          .first(),
      ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    });

    test('find: Skip to results sends no skip and the results page asks the question', async ({
      page,
    }) => {
      await open(page, 'find', { query: 'food and rent' });
      const results = page.getByTestId('guide-see-results');
      await expect(results).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(results).toHaveText('Skip to results');
      const heading = page.locator('#guide-question');
      test.skip(
        !(await heading.isVisible()),
        'the location step comes first for this tenant',
      );
      await expect(heading).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const asked = await heading.innerText();
      await results.click();
      await page.waitForURL(/\/search/, { timeout: SEARCH_NAV_TIMEOUT_MS });
      expect(page.url()).not.toMatch(/unanswered=|not_needed=/);
      await expect(
        page
          .getByRole('heading', { name: asked })
          .filter({ visible: true })
          .first(),
      ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    });

    test('results-page guide: Skip to results sends unanswered and the question never returns', async ({
      page,
    }) => {
      test.skip(viewport.width > 600, 'the refine guide is the phone sheet');
      await open(page, 'search', { ...RESULTS, refine: '1' });
      await skipUnlessV2(page);
      const skip = page.getByTestId('guide-see-results');
      await expect(skip).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const heading = page.locator('#guide-question');
      await expect(heading).toBeVisible();
      const asked = await heading.innerText();
      await skip.click();
      await expect(page).toHaveURL(/unanswered=/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await page.reload({ waitUntil: 'networkidle' });
      await expect(
        page.getByRole('heading', { name: asked }).filter({ visible: true }),
      ).toHaveCount(0);
    });

    test('a question beside the results starts without the Other box', async ({
      page,
    }) => {
      await open(page, 'search', {
        ...RESULTS,
        unanswered: 'N-FOD-01,N-FOD-02,N-FOD-03,N-FOD-04,N-FOD-05,N-FOD-06',
      });
      await skipUnlessV2(page);
      const box = page
        .locator('[data-question^="broaden:"]')
        .filter({ visible: true })
        .first();
      test.skip(!(await box.isVisible()), 'no broadening question');
      const toggle = box.getByTestId('refine-toggle');
      await expect(async () => {
        if ((await toggle.getAttribute('aria-expanded')) === 'false') {
          await toggle.click();
        }
        await expect(box.getByTestId('show-more-options')).toBeVisible({
          timeout: 1000,
        });
      }).toPass();
      await expect(box.getByRole('textbox')).toHaveCount(0);
      await box.getByTestId('show-more-options').click();
      await expect(box.getByRole('textbox')).toHaveCount(1);
    });

    test('the focused search box never covers the question', async ({
      page,
    }) => {
      await open(page, 'search', RESULTS);
      await skipUnlessV2(page);
      const question = page
        .locator('[data-question]')
        .filter({ visible: true })
        .first();
      const input = page.getByTestId('search-inline-input');
      await input.click();
      await expect(input).toBeFocused();
      const form = await page
        .getByTestId('search-inline-input')
        .locator('xpath=ancestor::form[1]')
        .evaluate((el) => {
          const boxes = [...el.querySelectorAll('*')]
            .map((child) => child.getBoundingClientRect())
            .filter((box) => box.width > 0 && box.height > 0);
          return {
            left: Math.min(...boxes.map((box) => box.left)),
            right: Math.max(...boxes.map((box) => box.right)),
            bottom: Math.max(...boxes.map((box) => box.bottom)),
          };
        });
      const box = (await question.boundingBox())!;
      const besideForm = box.x >= form.right || box.x + box.width <= form.left;
      expect(besideForm || box.y >= form.bottom).toBe(true);

      const toggle = page
        .getByTestId('show-more-options')
        .filter({ visible: true });
      await toggle.click();
      await expect(toggle).toHaveCount(0);
    });
  });
}

test.describe('v2 sign-off fixes on the phone map', () => {
  test.use({ viewport: PHONE });
  test.setTimeout(120_000);

  test('the map view has a menu button', async ({ page }) => {
    await open(page, 'search', RESULTS);
    await skipUnlessV2(page);
    await page.getByText('Map', { exact: true }).first().click();
    await page.getByTestId('map-menu-button').click();
    const menu = page.getByRole('navigation', { name: 'Mobile primary' });
    await expect(menu).toBeVisible();
    await menu.locator('a[href="/"]').click();
    await page.waitForURL((url) => !url.pathname.endsWith('/search'));
    await expect(menu).toHaveCount(0);
  });
});
