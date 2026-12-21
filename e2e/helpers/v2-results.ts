import { type Locator, type Page, expect } from '@playwright/test';

import { SEARCH_NAV_TIMEOUT_MS } from '../timeouts';
import { LOCALE } from './navigation';
import { siteUrl } from './url';

export const SEATTLE_CITY = {
  location: 'Seattle, Washington, United States',
  coords: '-122.330286,47.603243',
  region: 'place:5363000',
};

export const SEATTLE_ADDRESS = {
  location: '722 18th Avenue, Seattle, Washington 98122',
  coords: '-122.308536,47.608753',
};

const API_LIMIT = '100';

export type V2Hit = {
  _id: string;
  _source: {
    id?: string;
    name?: string;
    service_at_location_id?: string;
    phone?: string;
    url?: string;
    location?: {
      physical_address?: { address_1?: string };
      point?: unknown;
    };
  };
  distance_miles?: number;
  matched_needs?: string[];
};

export type V2Answer = {
  search: { hits: { total: { value: number }; hits: V2Hit[] } };
  need_tabs?: { key: string; count: number | null; ids: string[] }[];
  clarification: {
    questions: {
      id: string;
      options: { label: string; value: string; description?: string }[];
    }[];
  };
};

export async function openV2Results(
  page: Page,
  query: string,
  extra: Record<string, string> = {},
  place: Record<string, string> = SEATTLE_CITY,
) {
  const params = new URLSearchParams({
    query,
    query_type: 'text',
    ...place,
    ...extra,
  });
  await page.goto(siteUrl(`${LOCALE}/search?${params}`), {
    waitUntil: 'domcontentloaded',
  });
  await expect(matchesControl(page)).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

export async function fetchV2Answer(
  page: Page,
  extra: Record<string, string> = {},
): Promise<V2Answer> {
  const params = new URL(page.url()).searchParams;
  for (const key of ['query_type', 'sllc', 'card']) params.delete(key);
  params.set('limit', API_LIMIT);
  params.set('locale', LOCALE);
  for (const [key, value] of Object.entries(extra)) params.set(key, value);
  const response = await page.request.get(siteUrl(`api/v2-search?${params}`));
  expect(response.status(), 'v2 search API').toBe(200);
  return response.json();
}

export const matchesControl = (page: Page) =>
  page.getByTestId('matches-select').filter({ visible: true });

export async function readMatches(page: Page) {
  const text = (await matchesControl(page).innerText()).replace(/\s+/g, ' ');
  const found = /^(?:Matches:? )*(.*?) ?[:·] ?([\d,]+)/.exec(text);
  if (!found) throw new Error(`Unreadable Matches control: "${text}"`);
  return {
    view: found[1],
    number: Number(found[2].replaceAll(',', '')),
  };
}

export async function readViewOptions(page: Page) {
  await matchesControl(page).getByRole('combobox').click();
  const options = page.getByRole('listbox').getByRole('option');
  await expect(options.first()).toBeVisible();
  const texts = await options.allInnerTexts();
  await page.keyboard.press('Escape');
  await expect(options).toHaveCount(0);
  return texts.map((text) => {
    const found = /^(.*) \(([\d,]+)\)$/.exec(text.trim());
    if (!found) throw new Error(`Unreadable view option: "${text}"`);
    return {
      name: found[1],
      count: Number(found[2].replaceAll(',', '')),
    };
  });
}

export async function chooseView(page: Page, name: string) {
  await matchesControl(page).getByRole('combobox').click();
  await page.getByRole('option', { name: new RegExp(`^${name} \\(`) }).click();
  await expect.poll(async () => (await readMatches(page)).view).toBe(name);
}

export const resultCards = (page: Page): Locator =>
  page.locator('[data-search-result] > div[id]:not([id=""]):visible');

export const cardIds = (page: Page) =>
  resultCards(page).evaluateAll((cards) => [
    ...new Set(cards.map((card) => card.id)),
  ]);

export const questionBox = (page: Page) =>
  page.getByTestId('search-refine-question').filter({ visible: true }).first();

export async function answerFirstOption(page: Page) {
  const before = page.url();
  await questionBox(page)
    .getByTestId('option-card')
    .first()
    .getByRole('button')
    .click();
  await questionBox(page)
    .getByRole('button', { name: /continue/i })
    .click();
  await expect(page).not.toHaveURL(before, { timeout: SEARCH_NAV_TIMEOUT_MS });
}
