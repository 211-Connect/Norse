import type { Page } from '@playwright/test';

import { baseURL } from '../../playwright.config';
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

export function openTextSearch(
  page: Page,
  query: string,
  params: Record<string, string> = SEATTLE,
) {
  return page.goto(v2Url('search', { query, query_type: 'text', ...params }));
}
