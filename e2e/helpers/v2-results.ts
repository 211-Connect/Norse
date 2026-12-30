import { expect, type Page } from '@playwright/test';

import { baseURL } from '../../playwright.config';
import { getCurrentTenant, V2_API_SITES } from '../fixtures/tenants';
import { isV2SearchEnabled } from './live-config';
import { LOCALE } from './navigation';
import { SEARCH_NAV_TIMEOUT_MS } from '../timeouts';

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

function currentV2Site() {
  const { key } = getCurrentTenant();
  const site = V2_API_SITES.find((each) => each.key === key);
  if (!site) throw new Error(`No v2 places for ${key} in V2_API_SITES`);
  return site;
}

export function siteTown() {
  const [town] = currentV2Site().towns;
  return {
    location: town.label,
    coords: town.coords!.join(),
    region: town.regionId!,
  };
}

export function siteTownPoint(): [number, number] {
  return currentV2Site().towns[0].coords!;
}

export function sitePersonPoint(): [number, number] {
  return currentV2Site().person.coords!;
}

export function sitePerson() {
  return {
    location: currentV2Site().person.label,
    coords: sitePersonPoint().join(),
  };
}

export function hasWashingtonV2Data() {
  return isV2SearchEnabled() && getCurrentTenant().key === 'WA';
}

export function openTextSearch(
  page: Page,
  query: string,
  params: Record<string, string> = SEATTLE,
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
  await (await shownMatchesTrigger(page)).click();
  await page.getByRole('option', { name: entry }).click();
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
