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

/** How a search follows the one on screen; sent as `x-refinement-type`. */
export const REFINEMENT_TYPES = [
  'next_page',
  'refine',
  'answered_questions',
  'widened_distance',
] as const;
export type RefinementType = (typeof REFINEMENT_TYPES)[number];

const refinementTypeSchema = z.enum(REFINEMENT_TYPES);

function isRefinementType(value: unknown): value is RefinementType {
  return refinementTypeSchema.safeParse(value).success;
}

/** A result card was clicked: the resource page gets `x-search-id` and `x-rank`. */
export type ResultNavFrom = {
  routeKind: 'resource';
  searchId: string;
  rank: number;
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
 * The cookie value split on `.`: `[searchId, 'result', rank]` or
 * `[searchId, refinementType]`. At most 64 characters (the longest valid value
 * is a UUID, `.result.` and a ten-digit rank).
 */
const navFromSchema = z.pipe(
  z.pipe(
    z.string().check(z.maxLength(64)),
    z.transform((value) => value.split('.')),
  ),
  z.union([
    z.pipe(
      z.tuple([searchIdSchema, z.literal('result'), rankTextSchema]),
      z.transform(([searchId, , rank]): NavFrom => ({
        routeKind: 'resource',
        searchId,
        rank,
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
 * The cookie value: `<searchId>.result.<rank>` or `<searchId>.<refinementType>`,
 * e.g. `0193b6e2-….result.3` or `0193b6e2-….next_page`. Not validated: the
 * value is ours, and whoever reads the cookie back parses it (`parseNavFrom`).
 */
export function encodeNavFrom(navFrom: NavFrom): string {
  return navFrom.routeKind === 'resource'
    ? `${navFrom.searchId}.result.${navFrom.rank}`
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
  const [searchId, kind, rank] = value.split('.');
  return kind === 'result'
    ? { routeKind: 'resource', searchId, rank: Number(rank) }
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
 * `x-search-id` and `x-rank` for a resource call; empty unless a valid result
 * click. Validates: `getResource` is a server action a client can call with
 * any arguments.
 */
export function resourceNavHeaders(
  searchId: string | undefined,
  rank: number | undefined,
): Record<string, string> {
  const id = normalizeSearchId(searchId);
  const position = normalizeRank(rank);
  if (!id || position === undefined) return {};
  return { 'x-search-id': id, 'x-rank': String(position) };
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
