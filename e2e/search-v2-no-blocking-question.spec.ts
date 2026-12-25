import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** No question hides the results; only the place question stands before them. A need question sits on top of the results. */

const tenant = getCurrentTenant();
/** Broad enough that the API marks its need question 'before results'. */
const BROAD_NEED = 'housing';

function findUrl(params: Record<string, string>) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/find`, base);
  url.searchParams.set('query', BROAD_NEED);
  url.searchParams.set('query_type', 'text');
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.href;
}

for (const width of [390, 1280]) {
  test.describe(`at ${width}`, () => {
    test.beforeEach(async ({ page }) => {
      test.skip(!tenant.areaSearch, 'v2 tenants only');
      await page.setViewportSize({ width, height: 900 });
    });

    test('a search with a place goes to the results with no stop', async ({
      page,
    }) => {
      await page.goto(
        findUrl({ location: 'Seattle', coords: '-122.3321,47.6062' }),
      );
      await expect(page).toHaveURL(/\/search\?/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.getByTestId('resource-link').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
    });

    test('a search with no place still asks where to look', async ({
      page,
    }) => {
      await page.goto(findUrl({}));
      await expect(page.getByText('Where should we look?')).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
    });

    // A person who searches a broad need sees results at once, with the question that narrows them on top.
    test('a before-results question sits on top of the results, which show at once', async ({
      page,
    }) => {
      const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
      const url = new URL(`${LOCALE}/search`, base);
      url.searchParams.set('query', BROAD_NEED);
      url.searchParams.set('query_type', 'text');
      url.searchParams.set('location', 'Seattle');
      url.searchParams.set('coords', '-122.3321,47.6062');
      const api = await page.request.get(
        `${base}api/v2-search?${new URLSearchParams({
          query: BROAD_NEED,
          location: 'Seattle',
          coords: '-122.3321,47.6062',
          locale: LOCALE,
        })}`,
      );
      expect(api.ok()).toBe(true);
      const body = await api.json();
      await page.goto(url.href);
      expect(Array.isArray(body.questions), 'the answer has questions').toBe(
        true,
      );
      const needQuestion = body.questions.find(
        (question: { kind: string; level: number }) =>
          question.kind === 'narrow' && question.level === 2,
      );
      await page.goto(url.href);
      if (tenant.key === 'WA') {
        expect(needQuestion, 'the answer has the need question').toBeTruthy();
      }
      test.skip(
        !needQuestion,
        'the API marks no need question before results for this search',
      );
      expect(needQuestion?.stem).toBeTruthy();
      const firstResult = page.getByTestId('resource-link').first();
      await expect(firstResult).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const question = page.getByRole('heading', {
        name: needQuestion!.stem,
        exact: false,
      });
      await expect(question.first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      const [questionBox, resultBox, viewport] = await Promise.all([
        question.first().boundingBox(),
        firstResult.boundingBox(),
        page.viewportSize(),
      ]);
      expect(questionBox!.y).toBeLessThan(resultBox!.y);
      expect(resultBox!.y).toBeLessThan(viewport!.height);
    });
  });
}
