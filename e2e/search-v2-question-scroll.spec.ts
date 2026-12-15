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
      await page.goto(searchUrl('homeless'));
      const question = page.getByTestId('search-refine-question');
      await expect(question).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const multiOption = question.locator('button[aria-pressed]');
      for (let step = 0; step < 4; step++) {
        if ((await multiOption.count()) > 0) break;
        const current = await question.getAttribute('data-question');
        const single = question
          .getByTestId('option-card')
          .locator('button')
          .first();
        if (!(await single.isVisible())) {
          await question.getByTestId('refine-toggle').click();
        }
        await expect(async () => {
          await single.click({ timeout: 2000 });
          await expect(question).not.toHaveAttribute(
            'data-question',
            current!,
            { timeout: 5000 },
          );
        }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      }
      await expect(multiOption.first()).toBeAttached({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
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
      await page.getByTestId('refine-continue').click();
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

test.describe('question above the results at 1280px', () => {
  test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
  test.use({ viewport: { width: 1280, height: 800 } });

  test('one question on the page: above the results, then in the left column once scrolled past', async ({
    page,
  }) => {
    await page.goto(searchUrl('food and rent'), { waitUntil: 'networkidle' });
    const question = page
      .getByTestId('search-refine-question')
      .filter({ visible: true });
    const leftColumn = page.locator('#filter-panel');
    await expect(question).toHaveCount(1, { timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(leftColumn.getByTestId('search-refine-question')).toHaveCount(
      0,
    );
    await expect(page.getByTestId('result-rank').first()).toBeInViewport();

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
      leftColumn.getByTestId('search-refine-question'),
    ).toBeVisible();
    await expect(question).toHaveCount(1);
    await expect(question.getByTestId('option-card').first()).toBeInViewport();
  });
});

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

    test('no jump: results stay put, one question, a small bar under the header', async ({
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
      await expect(page.locator('#filter-panel')).toBeInViewport();
      await expect(page.getByTestId('question-placeholder')).toHaveCount(1);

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

      await expect(page.getByTestId('question-dock')).toHaveCount(0);
      await expect(
        page.locator('#filter-panel').getByTestId('refine-toggle'),
      ).toBeVisible();
      await expect(
        page.locator('#filter-panel').getByTestId('search-refine-question'),
      ).toBeVisible();
      await expect(question).toHaveCount(1);
      await expect(page.getByTestId('question-placeholder')).toHaveCount(0);
      expect(await cardTop()).toBe(before);
    });
  });
}
