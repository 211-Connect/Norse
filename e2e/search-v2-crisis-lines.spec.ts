import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  clickUntil,
  expect,
  hasWashingtonV2Data,
  LOCALE,
  test,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** The crisis lines on the results page: each service once, one count, one card. */

const PLACE = {
  location: 'Yakima, Washington',
  coords: '-120.5059,46.6021',
  region: 'place:5380010',
};
const TOPIC = {
  query: 'RP-1500.1400-800',
  query_label: 'Suicide Prevention Hotlines',
  query_type: 'taxonomy',
};
const WORDS = { query: 'suicide crisis', query_type: 'text' };
const WORDS_WITH_LINES_OUTSIDE_THE_LIST = {
  query: 'overdose',
  query_type: 'text',
};

async function openResults(page: Page, search: Record<string, string>) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const query = new URLSearchParams({ ...search, ...PLACE });
  await page.goto(new URL(`${LOCALE}/search?${query}`, base).href);
  await expect(page.getByTestId('crisis-card')).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await expect(page.getByTestId('crisis-more-toggle')).toBeVisible();
}

const openLines = (page: Page) => {
  const toggle = page.getByTestId('crisis-more-toggle');
  return clickUntil(
    toggle,
    async () => (await toggle.getAttribute('aria-expanded')) === 'true',
  );
};

const cards = (page: Page) => page.getByTestId('result-card');

const shownCount = async (page: Page) => {
  const menu = page.getByTestId('matches-select');
  await expect(menu).toBeVisible();
  const text = await menu.innerText();
  return Number(/· ([\d,]+)/.exec(text)?.[1].replace(',', ''));
};

const partsOf = (page: Page) =>
  cards(page).evaluateAll((all) =>
    all.map((card) =>
      [...card.querySelectorAll<HTMLElement>('[data-component-id]')].map(
        (part) => part.dataset.componentId!,
      ),
    ),
  );

const pairsOf = (parts: string[]) =>
  parts.flatMap((part, i) => parts.slice(i + 1).map((next) => [part, next]));

for (const viewport of [
  { width: 390, height: 844 },
  { width: 834, height: 1112 },
  { width: 1280, height: 900 },
]) {
  test.describe(`crisis lines at ${viewport.width}px`, () => {
    test.use({ viewport });
    test.beforeEach(() => {
      test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
    });

    for (const [name, search] of Object.entries({
      'a picked topic': TOPIC,
      'typed words': WORDS,
      'typed words with lines outside the list':
        WORDS_WITH_LINES_OUTSIDE_THE_LIST,
    })) {
      // A person in crisis reads each service once, and the number above the list is the number of services below it.
      test(`${name}: each service stands once and the number equals the cards`, async ({
        page,
      }) => {
        await openResults(page, search);
        const closed = await shownCount(page);
        await openLines(page);
        const ids = await cards(page).evaluateAll((all) =>
          all.map(({ id }) => id),
        );
        expect(new Set(ids).size, 'services on the page').toBe(ids.length);
        expect(await shownCount(page), 'number in the menu').toBe(ids.length);
        expect(closed, 'number with the lines closed').toBe(ids.length);
      });

      // The extra crisis lines look like every other card.
      test(`${name}: every card has its parts in one order`, async ({
        page,
      }) => {
        await openResults(page, search);
        await openLines(page);
        const pairs = (await partsOf(page)).flatMap(pairsOf);
        const orders = new Set(pairs.map(([a, b]) => `${a} > ${b}`));
        const turned = [...orders].filter((order) =>
          orders.has(order.split(' > ').reverse().join(' > ')),
        );
        expect(turned).toEqual([]);
      });
    }

    // A short list that is complete says nothing about results that did not load.
    test('a picked topic: no failed load under a complete list', async ({
      page,
    }) => {
      await openResults(page, TOPIC);
      await cards(page).last().scrollIntoViewIfNeeded();
      await expect(page.getByTestId('load-more')).toHaveCount(0);
    });

    test('Show fewer closes the extra lines again', async ({ page }) => {
      await openResults(page, WORDS);
      const closed = await cards(page).count();
      await openLines(page);
      const extra = cards(page).nth(3);
      await expect(extra.getByTestId('crisis-service-label')).toBeVisible();
      await extra.click({ position: { x: 5, y: 5 } });
      await page.getByTestId('crisis-more-toggle').click();
      await expect(cards(page)).toHaveCount(closed);
    });
  });
}
