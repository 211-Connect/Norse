/**
 * The `nav-from` cookie (ISS-2918, docs/nav-from.md): tells the next request
 * which search, and which position in it, a navigation came from.
 *
 * Pure and isomorphic: no Next.js runtime, no `document`. Used by the proxy
 * (`src/middlewares/navFromMiddleware.ts`), the pages (`nav-from-server.ts`)
 * and the browser (`nav-from-client.ts`).
 *
 * The cookie is set by the browser and so is user-controlled: every value is
 * parsed strictly here before it reaches a page or a Norse-API header.
 */

import { z } from 'zod/mini';

import { isValidLocale } from '@/payload/i18n/locales';

export const NAV_FROM_COOKIE = 'nav-from';

/** Seconds. Long enough for one navigation, short enough not to leak into the next. */
export const NAV_FROM_MAX_AGE = 10;

/**
 * Request header the proxy sets for the page with the validated cookie value,
 * always overwriting what the client sent, so a client cannot forge it.
 */
export const NAV_FROM_REQUEST_HEADER = 'x-norse-nav-from';

/**
 * How a search follows the one on screen; sent as `x-refinement-type`. The same list as Norse-API's
 * `REFINEMENT_TYPES`: a new value goes there (and to the analytics database) first.
 */
export const REFINEMENT_TYPES = [
  'next_page',
  'refine',
  'answered_questions',
  'widened_distance',
  'filter_changed',
  'sort_changed',
  'age_changed',
  'narrowed_distance',
  'area_changed',
] as const;
export type RefinementType = (typeof REFINEMENT_TYPES)[number];

const refinementTypeSchema = z.enum(REFINEMENT_TYPES);

function isRefinementType(value: unknown): value is RefinementType {
  return refinementTypeSchema.safeParse(value).success;
}

/**
 * How a visitor reached a resource page, sent as `x-entry` (Norse-API
 * `RESOURCE_ENTRIES`): a card of a typed search, a card of a search started
 * from a topic card, or anything else (no result click).
 */
export const RESOURCE_ENTRIES = [
  'search_card',
  'topic_card',
  'deep_link',
] as const;
export type ResourceEntryValue = (typeof RESOURCE_ENTRIES)[number];

/** The entries a result click can carry: a deep link has no click. */
export const CARD_ENTRIES = ['search_card', 'topic_card'] as const;
export type CardEntry = (typeof CARD_ENTRIES)[number];

const cardEntrySchema = z.enum(CARD_ENTRIES);

/**
 * The cookie entry of a result click, from the card's `useResourceCardEntry`
 * (`ResourceEntry`): a search started from a topic card is `topic_card`, any
 * other search (typed, AI, a shared `/search` link) `search_card`.
 */
export function cardEntryOf(searchEntry: string): CardEntry {
  return searchEntry === 'topic_card' ? 'topic_card' : 'search_card';
}
const resourceEntrySchema = z.enum(RESOURCE_ENTRIES);

/**
 * A result card was clicked: the resource page gets `x-search-id`, `x-rank`
 * and `x-entry`.
 */
export type ResultNavFrom = {
  routeKind: 'resource';
  searchId: string;
  rank: number;
  entry: CardEntry;
};

/** A page change or refinement: the search gets `x-parent-request-id` and `x-refinement-type`. */
export type RefinementNavFrom = {
  routeKind: 'search';
  searchId: string;
  refinementType: RefinementType;
};

export type NavFrom = ResultNavFrom | RefinementNavFrom;

/** The page a value is for, and the only page that may consume it. */
export type NavFromRouteKind = NavFrom['routeKind'];

/**
 * A searchId is Norse-API's request id (UUIDv7) or, for a Norse cache hit,
 * one Norse makes; any RFC 9562 UUID is accepted, lower-cased.
 */
const searchIdSchema = z.pipe(
  z.uuid(),
  z.transform((value) => value.toLowerCase()),
);

function normalizeSearchId(value: unknown): string | undefined {
  const parsed = searchIdSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/**
 * 1-based position of a result card: a positive integer up to Postgres `int4`,
 * so a forged cookie cannot overflow anything downstream.
 */
const rankNumberSchema = z.int().check(z.positive(), z.lte(2_147_483_647));

/** A rank as written in the cookie: digits only, no leading zero. */
const rankTextSchema = z.pipe(
  z.string().check(z.regex(/^[1-9][0-9]*$/)),
  z.pipe(z.transform(Number), rankNumberSchema),
);

const rankSchema = z.union([rankNumberSchema, rankTextSchema]);

function normalizeRank(value: unknown): number | undefined {
  const parsed = rankSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/**
 * The cookie value split on `.`: `[searchId, 'result', rank, entry]` or
 * `[searchId, refinementType]`. At most 80 characters (the longest valid value
 * is a UUID, `.result.`, a ten-digit rank and `.search_card`: 66).
 *
 * `[searchId, 'result', rank]` without an entry is the format before ISS-3069,
 * still set by a page loaded before the deploy for a few seconds: a search card.
 */
const navFromSchema = z.pipe(
  z.pipe(
    z.string().check(z.maxLength(80)),
    z.transform((value) => value.split('.')),
  ),
  z.union([
    z.pipe(
      z.tuple([
        searchIdSchema,
        z.literal('result'),
        rankTextSchema,
        cardEntrySchema,
      ]),
      z.transform(([searchId, , rank, entry]): NavFrom => ({
        routeKind: 'resource',
        searchId,
        rank,
        entry,
      })),
    ),
    z.pipe(
      z.tuple([searchIdSchema, z.literal('result'), rankTextSchema]),
      z.transform(([searchId, , rank]): NavFrom => ({
        routeKind: 'resource',
        searchId,
        rank,
        entry: 'search_card',
      })),
    ),
    z.pipe(
      z.tuple([searchIdSchema, refinementTypeSchema]),
      z.transform(([searchId, refinementType]): NavFrom => ({
        routeKind: 'search',
        searchId,
        refinementType,
      })),
    ),
  ]),
);

/**
 * The cookie value: `<searchId>.result.<rank>.<entry>` or
 * `<searchId>.<refinementType>`, e.g. `0193b6e2-….result.3.topic_card` or
 * `0193b6e2-….next_page`. Not validated: the
 * value is ours, and whoever reads the cookie back parses it (`parseNavFrom`).
 */
export function encodeNavFrom(navFrom: NavFrom): string {
  return navFrom.routeKind === 'resource'
    ? `${navFrom.searchId}.result.${navFrom.rank}.${navFrom.entry}`
    : `${navFrom.searchId}.${navFrom.refinementType}`;
}

/**
 * Strict parse of a cookie value, which the browser sends and anyone can
 * change; anything unexpected is `undefined`. For the proxy.
 */
export function parseNavFrom(value: unknown): NavFrom | undefined {
  const parsed = navFromSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/**
 * Splits the value the proxy forwarded in `x-norse-nav-from`. Not validated:
 * the proxy sets that header only from a value `parseNavFrom` accepted and
 * always drops one sent by the client.
 */
export function decodeForwardedNavFrom(
  value: string | null,
): NavFrom | undefined {
  if (!value) return undefined;
  const [searchId, kind, rank, entry] = value.split('.');
  return kind === 'result'
    ? {
        routeKind: 'resource',
        searchId,
        rank: Number(rank),
        // Not validated, like the rest: the proxy forwards only a value
        // parseNavFrom accepted, re-encoded by encodeNavFrom.
        entry: entry as CardEntry,
      }
    : { routeKind: 'search', searchId, refinementType: kind as RefinementType };
}

/**
 * The cookie's `Path`: the target page's pathname (custom base path and
 * locale prefix included), without a trailing slash. Scoping the cookie to
 * its target keeps every other page (in this or another tab) from receiving
 * it; the browser still sends it for the same path with a trailing slash.
 */
export function navFromCookiePath(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

/**
 * Whether `pathname` (without the custom base path) is the search results
 * page (`search`) or a resource page (`resource`), with or without a locale
 * prefix or trailing slash. Anything else consumes no cookie.
 */
export function navFromRouteKindOfPath(
  pathname: string,
): NavFromRouteKind | undefined {
  const segments = navFromCookiePath(pathname).split('/').slice(1);
  if (segments.length > 0 && isValidLocale(segments[0])) segments.shift();

  if (segments[0] !== 'search') return undefined;
  if (segments.length === 1) return 'search';
  if (segments.length === 2 && segments[1] !== '') return 'resource';
  return undefined;
}

/**
 * All `nav-from` values in a `Cookie` header, in the order the browser sent
 * them. Several can arrive at once: a refinement cookie scoped to `/search`
 * is also sent to `/search/<id>`.
 */
export function navFromCookieValues(cookieHeader: string | null): string[] {
  if (!cookieHeader) return [];
  const values: string[] = [];
  for (const part of cookieHeader.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== NAV_FROM_COOKIE) continue;
    values.push(part.slice(index + 1).trim());
  }
  return values;
}

/** The first valid value meant for `routeKind`, or `undefined`. */
export function pickNavFrom(
  values: readonly string[],
  routeKind: NavFromRouteKind,
): NavFrom | undefined {
  for (const value of values) {
    const navFrom = parseNavFrom(value);
    if (navFrom && navFrom.routeKind === routeKind) return navFrom;
  }
  return undefined;
}

/**
 * `x-search-id` and `x-rank` for a resource call, only for a valid result
 * click, and `x-entry` when a valid entry is given (each on its own, as sent:
 * Norse-API checks no rule between them). Validates: `getResource` is a server
 * action a client can call with any arguments.
 */
export function resourceNavHeaders(
  searchId: string | undefined,
  rank: number | undefined,
  entry?: string,
): Record<string, string> {
  const headers: Record<string, string> = {};
  const id = normalizeSearchId(searchId);
  const position = normalizeRank(rank);
  if (id && position !== undefined) {
    headers['x-search-id'] = id;
    headers['x-rank'] = String(position);
  }
  const parsedEntry = resourceEntrySchema.safeParse(entry);
  if (parsedEntry.success) headers['x-entry'] = parsedEntry.data;
  return headers;
}

/**
 * The entry of a resource page view: the result click's, or `deep_link`
 * without one (a link from outside, a bookmark, a reload, a result card the
 * cookie could not be set for).
 */
export function resourcePageEntry(
  navFrom: Pick<ResultNavFrom, 'entry'> | undefined,
): ResourceEntryValue {
  return navFrom?.entry ?? 'deep_link';
}

/**
 * `x-parent-request-id` and `x-refinement-type` for a search call; empty
 * unless valid. Validates: `findResources` is a server action too.
 */
export function searchNavHeaders(
  parentSearchId: string | undefined,
  refinementType: string | undefined,
): Record<string, string> {
  const id = normalizeSearchId(parentSearchId);
  if (!id || !isRefinementType(refinementType)) return {};
  return { 'x-parent-request-id': id, 'x-refinement-type': refinementType };
}

/** Whether a request is a speculative load the browser announces itself. */
const SPECULATIVE_PURPOSE = /prefetch|prerender|preview/i;

/**
 * Whether a request is a prefetch/prerender rather than the navigation the
 * cookie belongs to. The browser's own markers (`Sec-Purpose`, `Purpose`,
 * `X-Purpose`, `X-Moz`) reach the proxy. The App Router's `Next-Router-Prefetch`
 * is checked too but Next strips it before the proxy runs; it does reach the
 * page render (see `readNavFromRequest`). Docs: docs/nav-from.md, "Prefetches".
 */
export function isSpeculativeRequest(headers: Pick<Headers, 'get'>): boolean {
  if (headers.get('next-router-prefetch')) return true;
  if (headers.get('next-router-segment-prefetch')) return true;
  for (const name of ['sec-purpose', 'purpose', 'x-purpose', 'x-moz']) {
    const value = headers.get(name);
    if (value && SPECULATIVE_PURPOSE.test(value)) return true;
  }
  return false;
}
