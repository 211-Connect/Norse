import { type Page, expect } from '@playwright/test';

import { baseURL } from '../../playwright.config';
import { SEARCH_NAV_TIMEOUT_MS } from '../timeouts';
import { LOCALE } from './navigation';

/**
 * True when the URL is the search **results list** (has query string), not a
 * resource detail route (`/search/{id}`). Uses pathname segments so it works
 * with any host, `basePath` (`NEXT_PUBLIC_CUSTOM_BASE_PATH`), locale prefixes,
 * and `trailingSlash` (`…/search/?query=` vs `…/search?query=`) — see
 * `next.config.js`.
 */
export function isSearchResultsListUrl(url: URL): boolean {
  const segments = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
  return (
    segments.length > 0 && segments.at(-1) === 'search' && url.search.length > 0
  );
}

/**
 * True once a typed search is submitted: the results list (v1 and v2) or the
 * v2 guided page `/find` carrying the query.
 */
export function isSearchSubmittedUrl(url: URL): boolean {
  const segments = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
  return (
    isSearchResultsListUrl(url) ||
    (segments.at(-1) === 'find' && url.searchParams.has('query'))
  );
}

/**
 * True when the URL is a search resource detail route:
 * `.../search/{uuid}` (no query string required).
 */
export function isSearchResourceDetailUrl(url: URL): boolean {
  const segments = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
  const last = segments.at(-1) ?? '';
  const prev = segments.at(-2) ?? '';
  const uuidV4Like =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return prev === 'search' && uuidV4Like.test(last);
}

/**
 * True when the URL is an organization search results route:
 * `.../search?organization_id={id}`.
 */
export function isSearchOrganizationResultsUrl(url: URL): boolean {
  const segments = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
  return (
    segments.length > 0 &&
    segments.at(-1) === 'search' &&
    url.searchParams.get('organization_id') !== null
  );
}

/**
 * Use instead of `waitForURL` for in-app routes: resolves if the page is
 * already on a matching URL, and does not depend on a specific readystate.
 */
export async function expectPageUrl(
  page: Page,
  url: string | RegExp | ((url: URL) => boolean),
  options?: { timeout?: number },
) {
  await expect(page).toHaveURL(url, {
    timeout: options?.timeout ?? SEARCH_NAV_TIMEOUT_MS,
  });
}

/**
 * The number at the end of `text`, e.g. `1-25 of 10,000+` → 10000.
 *
 * - A trailing `+` is allowed: the list total is capped at
 *   `MAP_PINS_LIMIT` and renders `10,000+` (`ResultTotal`).
 * - Thousands separators may be `,` (en), `.` (es) or a (narrow) no-break
 *   space, depending on the locale `toLocaleString()` formats with.
 *
 * Returns 0 when there is no trailing number.
 */
export function parseTrailingInteger(text: string): number {
  const match = text.match(/(\d[\d.,\s\u00a0\u202f]*)\+?\s*$/);
  return match ? Number(match[1].replace(/\D/g, '')) : 0;
}

/** The total in a `#result-total` text (`1-25 of 10,000+`, `0-0 de 0`). */
export function parseTotalFromResultText(text: string): number {
  return parseTrailingInteger(text);
}

/** Escapes a string for safe interpolation into a single `RegExp` literal. */
export function toSingleRegexLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Absolute URL of the localized search results page for a query string. */
export function searchResultsUrl(params: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  return new URL(`${LOCALE}/search?${params}`, base).href;
}

function siteRoot(): URL {
  return new URL(baseURL.endsWith('/') ? baseURL : `${baseURL}/`);
}

/** Absolute URL of a site path, keeping the site's base path. */
export function siteUrl(path: string): string {
  return new URL(path.replace(/^\/+/, ''), siteRoot()).href;
}

/** Path of an href without the site's base path and trailing slash. */
export function sitePath(href: string): string {
  const root = siteRoot().pathname.replace(/\/+$/, '');
  const path = new URL(href, siteRoot()).pathname;
  const local = path.startsWith(`${root}/`) ? path.slice(root.length) : path;
  return local.replace(/\/+$/, '') || '/';
}
