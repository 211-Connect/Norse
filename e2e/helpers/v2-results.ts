import type { Page } from '@playwright/test';

import { baseURL } from '../../playwright.config';
import { getCurrentTenant } from '../fixtures/tenants';
import { isV2SearchEnabled } from './live-config';
import { LOCALE } from './navigation';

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

export function hasWashingtonV2Data() {
  return isV2SearchEnabled() && getCurrentTenant().key === 'WA';
}

export function openTextSearch(
  page: Page,
  query: string,
  params: Record<string, string> = SEATTLE,
  options?: Parameters<Page['goto']>[1],
) {
  return page.goto(
    v2Url('search', { query, query_type: 'text', ...params }),
    options,
  );
}

const matchesTrigger = (page: Page) =>
  page.getByTestId('matches-select').getByRole('combobox');

export async function pickFromMatches(page: Page, entry: RegExp) {
  await matchesTrigger(page).click();
  await page.getByRole('option', { name: entry }).click();
}

export async function matchesEntries(page: Page) {
  await matchesTrigger(page).click();
  const entries = await page.getByRole('option').allInnerTexts();
  await page.keyboard.press('Escape');
  return entries.map((entry) => entry.trim());
}

export async function matchesCount(page: Page) {
  const text = await matchesTrigger(page).innerText();
  return Number(/·\s*([\d,]+)/.exec(text)?.[1].replace(/\D/g, '') ?? NaN);
}
