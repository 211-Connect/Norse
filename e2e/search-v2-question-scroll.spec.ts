import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** After Continue on a scrolled question, the next question's top is in view. */

const tenant = getCurrentTenant();

function searchUrl(query: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', query);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  return url.href;
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test.describe(`question scroll at ${viewport.width}px`, () => {
    test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
    test.use({ viewport });

    test('Continue on a scrolled question scrolls to the next question top', async ({
      page,
    }) => {
      await page.goto(searchUrl('food and rent'));
      const question = page
        .getByTestId('search-refine-question')
        .filter({ visible: true });
      await expect(question).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const firstId = await question.getAttribute('data-question');
      const toggle = question.getByTestId('refine-toggle');
      const option = question
        .getByTestId('option-card')
        .locator('button[aria-pressed="false"]')
        .first();
      await expect(async () => {
        if (!(await option.isVisible())) await toggle.click();
        await expect(option).toBeVisible({ timeout: 2000 });
      }).toPass();
      await option.click();
      await page.evaluate(() => window.scrollTo(0, 400));
      await page.waitForTimeout(300);
      const proceed = page.getByTestId('refine-continue');
      if (!(await proceed.isVisible())) await toggle.click();
      await proceed.click();
      await expect(question).not.toHaveAttribute('data-question', firstId!, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect
        .poll(
          async () =>
            (await question.evaluate((el) => el.getBoundingClientRect().top)) >=
            -1,
          { timeout: 5000 },
        )
        .toBe(true);
    });
  });
}

test.describe('question at 390px', () => {
  test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
  test.use({ viewport: { width: 390, height: 844 } });

  test('one question, and the first result starts in the first screen', async ({
    page,
  }) => {
    await page.goto(searchUrl('food and rent'), { waitUntil: 'networkidle' });
    await expect(
      page.getByTestId('search-refine-question').filter({ visible: true }),
    ).toHaveCount(1, { timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(page.getByTestId('result-rank').first()).toBeInViewport();
  });
});

{
  test.describe('question place at 1280px', () => {
    test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
    test.use({ viewport: { width: 1280, height: 800 } });

    test('one question in the results column; scrolling past it moves nothing', async ({
      page,
    }) => {
      await page.goto(searchUrl('food and rent'), {
        waitUntil: 'networkidle',
      });
      const question = page
        .getByTestId('search-refine-question')
        .filter({ visible: true });
      await expect(question).toHaveCount(1, { timeout: SEARCH_NAV_TIMEOUT_MS });
      const firstCard = page.getByTestId('result-rank').first();
      await expect(firstCard).toBeInViewport();
      await expect(
        page.locator('#filter-panel').getByTestId('search-refine-question'),
      ).toHaveCount(0);

      const cardTop = () =>
        firstCard.evaluate((el) => {
          let scroller = el.parentElement;
          while (
            scroller &&
            !/auto|scroll/.test(getComputedStyle(scroller).overflowY)
          )
            scroller = scroller.parentElement;
          return el.getBoundingClientRect().top + (scroller?.scrollTop ?? 0);
        });
      const before = await cardTop();

      await question.evaluate((card) => {
        let scroller = card.parentElement;
        while (
          scroller &&
          !/auto|scroll/.test(getComputedStyle(scroller).overflowY)
        )
          scroller = scroller.parentElement;
        scroller?.scrollBy(0, card.getBoundingClientRect().bottom + 200);
      });

      await expect(
        page.locator('#search-container').getByTestId('search-refine-question'),
      ).toHaveCount(1);
      expect(await cardTop()).toBe(before);
    });
  });
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test.describe(`question scrolled past at ${viewport.width}px`, () => {
    test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
    test.use({ viewport });

    test('2.20 it never covers the first result, then stays as one row', async ({
      page,
    }) => {
      await page.goto(searchUrl('food'), { waitUntil: 'networkidle' });
      const question = page
        .getByTestId('search-refine-question')
        .filter({ visible: true });
      await expect(question).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const card = (await question.boundingBox())!;
      const first = (await page
        .getByTestId('result-rank')
        .first()
        .boundingBox())!;
      expect(card.y + card.height).toBeLessThanOrEqual(first.y + 1);

      const pinned = page.locator('[data-pinned]');
      await expect(async () => {
        await page.mouse.move(viewport.width / 4, viewport.height - 100);
        await page.mouse.wheel(0, 900);
        await expect(pinned).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await page.mouse.wheel(0, 3000);
      await expect(pinned).toBeInViewport();

      await expect
        .poll(() =>
          pinned
            .getByRole('group')
            .first()
            .evaluate((group) => {
              const frame = group.getBoundingClientRect();
              return [...group.querySelectorAll('button[aria-pressed]')].filter(
                (button) => {
                  const box = button.getBoundingClientRect();
                  const inRow = box.top < frame.bottom - 1;
                  return (
                    inRow &&
                    (box.bottom > frame.bottom + 1 ||
                      box.right > frame.right + 1)
                  );
                },
              ).length;
            }),
        )
        .toBe(0);
    });
  });
}
