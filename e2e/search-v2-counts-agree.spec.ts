import { type Page } from '@playwright/test';

import { baseURL } from '../playwright.config';

import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  getSearchMap,
  isV2SearchEnabled,
  LOCALE,
  test,
  waitForMapPinsLoaded,
  waitForSearchResultsSettled,
} from './helpers';
import { ASYNC_UI_TIMEOUT_MS } from './timeouts';

/**
 * Every count on the v2 results page counts locations: a card (leader) or a
 * "Plus N more" row (follower) is one location. "All results N", the Matches
 * options, the list lines, the "Plus N more" toggles, the map pins and the
 * pins endpoint all give the same number (Lucas 12-21, rule d2612-ad20).
 *
 * A map pin exists only for a location with a point, so the pin count is
 * compared with the located locations that the API returned.
 */

const FIX_STEP = 'counts-agree-api';
const PHONE_MAX_WIDTH = 640;
const LOAD_MORE_MAX_CLICKS = 20;
const SMALL_PAGE = 20;
const WHOLE_SEARCH = 200;

const VIEWPORTS = [
  { name: '1280', width: 1280, height: 900 },
  { name: '390', width: 390, height: 844 },
];

const SEARCHES = ['food pantry', 'housing', 'food and rent', 'dentist'];

const PINS_DIFFER_FROM_LOCATED = ['housing', 'food and rent', 'dentist'];
const TOTAL_DEPENDS_ON_PAGE_SIZE = ['food and rent', 'dentist'];

const AREA = {
  coords: '-122.3321,47.6062',
  location: 'Seattle',
  region: 'place:5363000',
};

type ApiHit = {
  _id: string;
  folded?: boolean;
  _source: { location?: { point?: unknown } };
};

type Matches = { active: number; options: { name: string; count: number }[] };

const numberOf = (text: string) => Number(text.replace(/[^\d]/g, ''));

function apiBase() {
  return baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
}

function searchUrl(query: string): string {
  const url = new URL(`${LOCALE}/search`, apiBase());
  url.searchParams.set('query', query);
  url.searchParams.set('query_type', 'text');
  for (const [key, value] of Object.entries(AREA)) {
    url.searchParams.set(key, value);
  }
  return url.href;
}

function skipUnlessMeasurable() {
  test.skip(
    getCurrentTenant().key !== 'WA',
    'the searches and the numbers are measured on WA data',
  );
  test.skip(!isV2SearchEnabled(), 'v2 search is off on this site');
}

async function loadEveryPage(page: Page) {
  const loadMore = page.getByTestId('load-more');
  const button = loadMore.getByRole('button');
  const lines = () =>
    page
      .locator('[data-testid="resource-link"], [data-testid="fold-row"]')
      .count();
  for (let round = 0; round < LOAD_MORE_MAX_CLICKS; round += 1) {
    if (!(await loadMore.isVisible())) break;
    const before = await lines();
    await expect
      .poll(
        async () => {
          if (!(await loadMore.isVisible())) return true;
          if ((await lines()) > before) return true;
          if (await button.isEnabled()) await button.click({ timeout: 1000 });
          return false;
        },
        {
          timeout: ASYNC_UI_TIMEOUT_MS,
          message:
            'Load more adds lines or goes away (a click before hydration is lost, so it is retried)',
        },
      )
      .toBe(true);
  }
  await expect(loadMore).toBeHidden();
}

async function readMatches(page: Page): Promise<Matches> {
  const matches = page.getByTestId('matches-select');
  await expect(matches).toBeVisible({ timeout: ASYNC_UI_TIMEOUT_MS });
  const trigger = matches.getByRole('combobox');
  if ((await trigger.count()) === 0) {
    const count = numberOf((await matches.innerText()).split(':').pop() ?? '');
    return { active: count, options: [] };
  }
  await trigger.click();
  const items = page.getByRole('option');
  const options = await items.evaluateAll((nodes) =>
    nodes.map((node) => ({
      text: node.textContent ?? '',
      selected: node.getAttribute('aria-selected') === 'true',
    })),
  );
  await page.keyboard.press('Escape');
  const parsed = options.map((option) => ({
    name: option.text.replace(/\s*\(.*$/, ''),
    count: numberOf(option.text.replace(/^.*\(/, '')),
    selected: option.selected,
  }));
  const active = parsed.find((option) => option.selected);
  if (!active) throw new Error('No Matches option is selected');
  return {
    active: active.count,
    options: parsed.map(({ name, count }) => ({ name, count })),
  };
}

async function toggleCounts(page: Page) {
  const texts = await page
    .getByTestId('fold-locations')
    .evaluateAll((nodes) => nodes.map((node) => node.textContent ?? ''));
  return texts.map((text) => Number(text.match(/\d+/)?.[0] ?? Number.NaN));
}

async function showPins(page: Page, width: number) {
  if (width < PHONE_MAX_WIDTH) {
    await page
      .getByTestId('results-view-toggle')
      .getByRole('button', { name: 'Map' })
      .click();
  }
  await waitForMapPinsLoaded(page);
}

async function pinTargetCount(page: Page) {
  return getSearchMap(page)
    .getByTestId('map-point')
    .evaluateAll((nodes) =>
      nodes.reduce(
        (sum, node) => sum + Number(node.getAttribute('data-resources')),
        0,
      ),
    );
}

async function apiSearch(
  request: Page['request'],
  query: string,
  limit: number,
) {
  const params = new URLSearchParams({
    query,
    ...AREA,
    locale: LOCALE,
    limit: String(limit),
  });
  const response = await request.get(`${apiBase()}api/v2-search?${params}`);
  expect(response.ok(), 'the search API answers').toBe(true);
  const { hits } = (await response.json()).search;
  return {
    total: hits.total.value as number,
    hits: hits.hits as ApiHit[],
  };
}

for (const viewport of VIEWPORTS) {
  test.describe(`every count on the results page agrees at ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });
    test.setTimeout(180_000);

    for (const query of SEARCHES) {
      test(`"${query}": All results, list lines, toggles and map pins`, async ({
        page,
        request,
      }) => {
        skipUnlessMeasurable();
        await page.goto(searchUrl(query));
        await waitForSearchResultsSettled(page);
        await expect(page.getByTestId('resource-link').first()).toBeVisible({
          timeout: ASYNC_UI_TIMEOUT_MS,
        });
        await loadEveryPage(page);

        const leaders = await page.getByTestId('resource-link').count();
        const followers = await page.getByTestId('fold-row').count();
        expect(leaders, 'the page lists results').toBeGreaterThan(0);
        const lines = leaders + followers;

        const matches = await readMatches(page);
        expect(matches.active, 'the shown Matches option').toBe(lines);
        for (const option of matches.options) {
          expect(
            option.count,
            `Matches option "${option.name}"`,
          ).toBeLessThanOrEqual(lines);
        }

        const toggles = await toggleCounts(page);
        expect(
          toggles.reduce((sum, count) => sum + count, 0),
          '"Plus N more" toggles add up to the follower rows',
        ).toBe(followers);

        await showPins(page, viewport.width);
        const whole = await apiSearch(request, query, WHOLE_SEARCH);
        const located = whole.hits.filter(
          (hit) => hit._source.location?.point,
        ).length;
        expect(located, 'the search has located locations').toBeGreaterThan(0);
        expect(
          await pinTargetCount(page),
          'map pins equal the located locations of the list',
        ).toBe(located);
        expect(
          located,
          'located locations are part of the list',
        ).toBeLessThanOrEqual(lines);
      });
    }
  });
}

test.describe('the pins endpoint and the search API count the same locations', () => {
  test.setTimeout(120_000);

  for (const query of SEARCHES) {
    const pinned = PINS_DIFFER_FROM_LOCATED.includes(query);
    const title = pinned
      ? `KNOWN FAILURE (${FIX_STEP}): "${query}": the pins endpoint holds a different number than the located list`
      : `"${query}": the pins endpoint holds one pin per located location`;
    test(title, async ({ request }) => {
      skipUnlessMeasurable();
      const { hits } = await apiSearch(request, query, WHOLE_SEARCH);
      const located = hits.filter((hit) => hit._source.location?.point).length;
      const params = new URLSearchParams({
        query,
        ...AREA,
        locale: LOCALE,
      });
      const response = await request.get(
        `${apiBase()}api/search-pins?v2=1&${params}`,
      );
      expect(response.ok(), 'the pins endpoint answers').toBe(true);
      const pins = (await response.json()).pins.length as number;
      expect(located, 'the list has located locations').toBeGreaterThan(0);
      expect(pins, 'the pins endpoint returns pins').toBeGreaterThan(0);
      if (pinned) {
        expect(
          pins !== located && Math.abs(pins - located) <= located * 0.15,
          `Norse-API /v2/search/pins and /v2/search differ by a few locations today (pins ${pins}, located ${located}); fix step ${FIX_STEP}. When this fails the counts match or the gap is large: rename the test and remove this pin`,
        ).toBe(true);
      } else {
        expect(pins, 'pins').toBe(located);
      }
    });
  }
});

test.describe('the total does not depend on the page size', () => {
  test.setTimeout(120_000);

  for (const query of SEARCHES) {
    const pinned = TOTAL_DEPENDS_ON_PAGE_SIZE.includes(query);
    const title = pinned
      ? `KNOWN FAILURE (${FIX_STEP}): "${query}": the total changes with the page size`
      : `"${query}": the total is the same for a small and a whole page`;
    test(title, async ({ request }) => {
      skipUnlessMeasurable();
      const small = await apiSearch(request, query, SMALL_PAGE);
      const whole = await apiSearch(request, query, WHOLE_SEARCH);
      expect(whole.total, 'the whole search is in one page').toBe(
        whole.hits.length,
      );
      expect(small.hits.length, 'the small page is cut').toBe(SMALL_PAGE);
      if (pinned) {
        expect(
          small.total,
          `the total of a ${SMALL_PAGE}-hit page is lower than the total of the whole search today; fix step ${FIX_STEP}. When this fails the totals match: rename the test and remove this pin`,
        ).toBeLessThan(whole.total);
        expect(
          small.total,
          'the small total is still near the whole total',
        ).toBeGreaterThan(whole.total * 0.85);
      } else {
        expect(small.total, 'total of the small page').toBe(whole.total);
      }
    });
  }
});
