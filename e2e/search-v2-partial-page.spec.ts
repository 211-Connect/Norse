import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  siteTown,
  expect,
  LOCALE,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

const tenant = getCurrentTenant();
const FAILED_LINE = 'More results did not load.';
const NOTICE = { code: 'partial_results', text: 'Some results are missing.' };

type Answer = { status?: number; partial?: boolean; empty?: boolean };

const cards = (page: Page) => page.locator('[data-search-result] [id]');
const loadMore = (page: Page) => page.getByTestId('load-more');
const failedLine = (page: Page) => loadMore(page).getByRole('status');

const emergencyCard = (page: Page) =>
  page
    .getByTestId('crisis-card')
    .or(page.getByTestId('crisis-prompt'))
    .or(page.getByTestId('search-emergency'))
    .filter({ visible: true })
    .first();

/** Enter, not a click: 'Jump to top' can slide over the button after a scroll. */
const askForMore = (page: Page) =>
  loadMore(page).getByRole('button').press('Enter');

async function openSearch(page: Page, query = 'food') {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const { location, coords } = siteTown();
  const params = new URLSearchParams({ query, location, coords });
  await page.goto(new URL(`${LOCALE}/search?${params}`, base).href);
  await waitForSearchResultsSettled(page);
}

async function skipWhereBestIsOnePage(page: Page) {
  await openSearch(page, 'housing');
  test.skip(
    await page.getByTestId('end-of-best').isVisible(),
    'the Best list of this site holds one page, so no second page exists',
  );
}

/** Runs a new search in the open page: the browser, not the server, asks. */
async function searchFor(page: Page, text: string) {
  const input = page.getByTestId('search-inline-input');
  await input.fill(text);
  await input.press('Enter');
  await page.waitForURL((url) => url.searchParams.get('query') === text, {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

async function stubSearch(
  page: Page,
  text: string,
  answerFor: (pageNumber: number, asked: number[]) => Answer,
) {
  const asked: number[] = [];
  await page.route('**/api/v2-search?**', async (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get('query') !== text || params.get('limit') === '1') {
      return route.fallback();
    }
    const pageNumber = Number(params.get('page') ?? '1');
    asked.push(pageNumber);
    const { status, partial, empty } = answerFor(pageNumber, asked);
    if (status) return route.fulfill({ status, json: {} });
    const response = await route.fetch();
    const json = await response.json();
    if (empty) Object.assign(json, { results: [], total_items: 0 });
    if (partial) json.notices = [...(json.notices ?? []), NOTICE];
    return route.fulfill({ response, json });
  });
  return asked;
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test.describe(`a list that did not load whole at ${viewport.width}px`, () => {
    test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
    test.use({ viewport });

    /**
     * A person who looks for help sees when a list is incomplete, and one click
     * brings the whole list, so no service stays hidden without a word.
     */
    test('an incomplete first page says so, and Load more brings the whole list', async ({
      page,
    }) => {
      await skipWhereBestIsOnePage(page);
      let whole = false;
      const asked = await stubSearch(page, 'housing', () => ({
        partial: !whole,
      }));
      await openSearch(page);
      await searchFor(page, 'housing');

      await expect(failedLine(page)).toHaveText(FAILED_LINE, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      const shown = await cards(page).count();
      expect(shown).toBeGreaterThan(0);
      await loadMore(page).scrollIntoViewIfNeeded();
      await expect(loadMore(page).getByRole('button')).toBeInViewport();
      await expect(failedLine(page)).toBeVisible();
      expect(asked).toEqual([1]);

      whole = true;
      await askForMore(page);

      await expect(failedLine(page)).toHaveCount(0, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect
        .poll(() => cards(page).count(), { timeout: SEARCH_NAV_TIMEOUT_MS })
        .toBeGreaterThan(shown);
      expect(asked.slice(0, 3)).toEqual([1, 1, 2]);
    });

    /**
     * A person who looks for help is not told that there is no help when the
     * list only failed to load.
     */
    test('an incomplete first page with no service does not say "No results"', async ({
      page,
    }) => {
      let whole = false;
      await stubSearch(page, 'housing', () => ({
        empty: true,
        partial: !whole,
      }));
      await openSearch(page);
      await searchFor(page, 'housing');

      await expect(failedLine(page)).toHaveText(FAILED_LINE, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.getByTestId('no-results-card')).toHaveCount(0);

      whole = true;
      await askForMore(page);
      await expect(page.getByTestId('no-results-card')).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
    });

    /**
     * A person who scrolls on sees when the next services did not load, and
     * Load more brings them. The list never ends early without a word.
     */
    test('a later page that fails says so, and Load more adds its services', async ({
      page,
    }) => {
      await skipWhereBestIsOnePage(page);
      let down = true;
      await stubSearch(page, 'housing', (pageNumber) => ({
        status: down && pageNumber > 1 ? 503 : undefined,
      }));
      await openSearch(page);
      await searchFor(page, 'housing');
      await loadMore(page).scrollIntoViewIfNeeded({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });

      await expect(failedLine(page)).toHaveText(FAILED_LINE, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      const shown = await cards(page).count();

      down = false;
      await askForMore(page);
      await expect
        .poll(() => cards(page).count(), { timeout: SEARCH_NAV_TIMEOUT_MS })
        .toBeGreaterThan(shown);
      await expect(failedLine(page)).toHaveCount(0);
    });

    /**
     * A person in danger gets the emergency card and its phone numbers at once,
     * also when the list under it is incomplete or loads again.
     */
    test('an incomplete list leaves the emergency card as it is', async ({
      page,
    }) => {
      const text = 'I want to kill myself';
      let whole = false;
      const asked = await stubSearch(page, text, () => ({ partial: !whole }));
      await openSearch(page);
      await searchFor(page, text);

      const card = emergencyCard(page);
      await expect(card).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(failedLine(page)).toHaveText(FAILED_LINE, {
        timeout: UI_SHELL_TIMEOUT_MS,
      });
      const before = await card.innerText();
      expect(before).toContain('988');

      whole = true;
      await askForMore(page);
      await expect
        .poll(() => asked.slice(0, 3), { timeout: SEARCH_NAV_TIMEOUT_MS })
        .toEqual([1, 1, 2]);
      await expect(loadMore(page).locator('[aria-busy="true"]')).toHaveCount(
        0,
        {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        },
      );
      await expect(failedLine(page)).toHaveCount(0);
      await expect(card).toBeVisible();
      expect(await card.innerText()).toBe(before);
    });
  });
}
