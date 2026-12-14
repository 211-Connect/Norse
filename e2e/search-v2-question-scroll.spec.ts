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
      const firstId = await question.getAttribute('data-question');
      const toggle = question.getByTestId('refine-toggle');
      if ((await toggle.getAttribute('aria-expanded')) === 'false')
        await toggle.click();
      await question
        .getByTestId('option-card')
        .locator('button[aria-pressed="false"]')
        .first()
        .click();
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

  test('scrolled past: compact header at top, options in the left column, one options set visible', async ({
    page,
  }) => {
    await page.goto(searchUrl('food and rent'), { waitUntil: 'networkidle' });
    const question = page.getByTestId('search-refine-question');
    const title = page.getByTestId('refine-question-title');
    await expect(title).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(question).toHaveCount(1);
    await expect(page.getByTestId('refine-compact-header')).toHaveCount(0);

    await question.evaluate((card) => {
      let scroller = card.parentElement;
      while (
        scroller &&
        !/auto|scroll/.test(getComputedStyle(scroller).overflowY)
      )
        scroller = scroller.parentElement;
      scroller?.scrollBy(0, card.getBoundingClientRect().bottom + 200);
    });

    await expect(page.getByTestId('refine-compact-header')).toBeInViewport();
    await expect(question).toHaveCount(1);
    await expect(question.getByTestId('option-card').first()).toBeInViewport();
    await expect(
      page.getByTestId('option-card').filter({ visible: true }).first(),
    ).toBeVisible();
    expect(
      await page.getByTestId('option-card').filter({ visible: true }).count(),
    ).toBe(await question.getByTestId('option-card').count());
  });
});
