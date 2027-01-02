import { expect, type Page } from '@playwright/test';

import { baseURL } from '../../playwright.config';
import { getCurrentTenant } from '../fixtures/tenants';
import { isV2SearchEnabled } from './live-config';
import { LOCALE } from './navigation';
import {
  PRESENCE_PROBE_TIMEOUT_MS,
  SEARCH_NAV_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
} from '../timeouts';

/** The server then leaves the first answer to the browser, where a test can replace it. */
export const askForFirstPageFromBrowser = (page: Page) =>
  page.setExtraHTTPHeaders({ 'next-url': `/${LOCALE}` });

export function v2Url(path: string, params: Record<string, string> = {}) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/${path}`, base);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.href;
}

export const SEATTLE = {
  location: 'Seattle, Washington',
  coords: '-122.3321,47.6062',
  region: 'place:5363000',
};

export const v2Places = () =>
  getCurrentTenant().v2Places ?? { city: SEATTLE, town: SEATTLE };

export function hasV2Places() {
  return isV2SearchEnabled() && !!getCurrentTenant().v2Places;
}

export const YAKIMA = {
  location: 'Yakima, Washington',
  coords: '-120.5059,46.6021',
  region: 'place:5380010',
};

export function hasWashingtonV2Data() {
  return isV2SearchEnabled() && getCurrentTenant().key === 'WA';
}

export function openTextSearch(
  page: Page,
  query: string,
  params: Record<string, string> = v2Places().city,
) {
  return page.goto(v2Url('search', { query, query_type: 'text', ...params }));
}

const matchesTrigger = (page: Page) =>
  page.getByTestId('matches-select').getByRole('combobox');

async function shownMatchesTrigger(page: Page) {
  const trigger = matchesTrigger(page);
  await expect(trigger, 'the result count is a menu').toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  return trigger;
}

export async function pickFromMatches(page: Page, entry: RegExp) {
  const trigger = await shownMatchesTrigger(page);
  const option = page.getByRole('option', { name: entry });
  await expect(async () => {
    if (!(await option.isVisible())) {
      await trigger.click({ timeout: PRESENCE_PROBE_TIMEOUT_MS });
    }
    await expect(option).toBeVisible({ timeout: PRESENCE_PROBE_TIMEOUT_MS });
  }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
  await option.click();
}

export async function matchesEntries(page: Page) {
  await (await shownMatchesTrigger(page)).click();
  await page.getByRole('option').first().waitFor();
  const entries = await page.getByRole('option').allInnerTexts();
  await page.keyboard.press('Escape');
  return entries.map((entry) => entry.trim());
}

export async function matchesCount(page: Page) {
  const text = await (await shownMatchesTrigger(page)).innerText();
  return Number(/·\s*([\d,]+)/.exec(text)?.[1].replace(/\D/g, '') ?? NaN);
}

export async function loadEveryCard(page: Page) {
  const loadMore = page.getByTestId('load-more');
  await expect(async () => {
    for (const end of await loadMore.all()) {
      await end.scrollIntoViewIfNeeded({ timeout: 2000 });
    }
    await expect(loadMore).toHaveCount(0, { timeout: 2000 });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS * 3 });
}

export async function expectOneCardPerCountedService(
  page: Page,
  total: number,
) {
  const cards = page.getByTestId('resource-link');
  await expect(cards).toHaveCount(total, { timeout: SEARCH_NAV_TIMEOUT_MS });
  const hrefs = await cards.evaluateAll((links) =>
    links.map((link) => link.getAttribute('href')),
  );
  expect(new Set(hrefs).size, 'each counted service has one card').toBe(total);
}

export const scrollToListEnd = async (page: Page) => {
  let last = -1;
  await expect
    .poll(
      async () => {
        const before = last;
        last = await page.evaluate(() => {
          const list = document.querySelector('#search-container')!;
          if (list.scrollHeight > list.clientHeight) {
            list.scrollTop = list.scrollHeight;
            return list.scrollHeight;
          }
          window.scrollTo(0, document.documentElement.scrollHeight);
          return document.documentElement.scrollHeight;
        });
        return last === before;
      },
      { intervals: [1_500], timeout: 60_000 },
    )
    .toBe(true);
};

export const textCoveredByJump = (page: Page) =>
  page.evaluate(() => {
    const jump = document.querySelector<HTMLElement>(
      '[data-testid="jump-to-top"]',
    )!;
    const over = jump.getBoundingClientRect();
    const texts = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    const covered: string[] = [];
    while (texts.nextNode()) {
      const text = texts.currentNode;
      const parent = text.parentElement!;
      if (!text.textContent?.trim() || jump.contains(parent)) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      const underJump = [...range.getClientRects()].some((rect) => {
        const x = Math.max(over.left, rect.left);
        const y = Math.max(over.top, rect.top);
        const width = Math.min(over.right, rect.right) - x;
        const height = Math.min(over.bottom, rect.bottom) - y;
        if (width <= 1 || height <= 1) return false;
        jump.style.visibility = 'hidden';
        const hit = document.elementFromPoint(x + width / 2, y + height / 2);
        jump.style.visibility = '';
        return parent.contains(hit);
      });
      if (underJump) covered.push(text.textContent);
    }
    return covered;
  });
