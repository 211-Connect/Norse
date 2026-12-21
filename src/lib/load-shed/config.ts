import {
  RESERVED_TOPIC_SLUGS,
  SLUG_PATTERN,
} from '../../app/(app)/features/landing-pages/lib/slugs';
import { localeSet } from '../../payload/i18n/locales';

/**
 * Per-tenant load limits (docs/load-shedding.md). Pure: no Node or Next
 * imports, so the proxy, the HTTP hook and tests can all load it.
 */

export const LOAD_SHED_DEFAULT_MAX_CONCURRENT_PER_TENANT = 20;
export const LOAD_SHED_DEFAULT_MAX_PER_MINUTE_PER_TENANT = 600;
export const LOAD_SHED_DEFAULT_LANDING_MAX_PER_MINUTE = 120;
export const LOAD_SHED_DEFAULT_SEARCH_ENGINE_MAX_CONCURRENT = 4;
export const LOAD_SHED_DEFAULT_SEARCH_ENGINE_MAX_PER_MINUTE = 300;
export const LOAD_SHED_DEFAULT_BOT_MAX_CONCURRENT = 4;
export const LOAD_SHED_DEFAULT_BOT_MAX_PER_MINUTE = 60;
/** Sent as `Retry-After` with every 429. */
export const LOAD_SHED_RETRY_AFTER_SECONDS = 30;
/** A Redis answer slower than this is treated as no answer (fail open). */
export const LOAD_SHED_REDIS_TIMEOUT_MS = 50;

/**
 * A non-negative integer env value; `0` turns the limit off. Unset or
 * invalid falls back to the default.
 */
export function parseLimit(
  value: string | undefined,
  fallback: number,
): number {
  if (value === undefined || value.trim() === '') return fallback;
  const limit = Number(value);
  return Number.isInteger(limit) && limit >= 0 ? limit : fallback;
}

/**
 * Named bots never use the tenants' limits, they have lanes of their own:
 * Google, Bing and link previews in one, every other named bot in the other, so neither can
 * use up the other's slots.
 */
export type BotLane = 'search_engine' | 'bot';

export interface BotLaneLimits {
  /** Requests in flight for the whole lane per instance, all tenants; 0 = off. */
  maxConcurrent: number;
  /** Requests per bot per calendar minute, all tenants and instances; 0 = off. */
  maxPerMinute: number;
}

export interface LoadShedLimits {
  /** Requests in flight per tenant per instance; 0 = off. */
  maxConcurrentPerTenant: number;
  /** Requests per tenant per calendar minute, across instances; 0 = off. */
  maxPerMinutePerTenant: number;
  /**
   * Landing-page requests per tenant per calendar minute, across instances,
   * from clients that sent no session cookie and name no bot; 0 = off.
   */
  landingMaxPerMinute: number;
  /** With a lane limit off, its bots count in the tenant's like everyone. */
  botLanes: Record<BotLane, BotLaneLimits>;
}

export function readLoadShedLimits(
  env: Record<string, string | undefined> = process.env,
): LoadShedLimits {
  return {
    maxConcurrentPerTenant: parseLimit(
      env.LOAD_SHED_MAX_CONCURRENT_PER_TENANT,
      LOAD_SHED_DEFAULT_MAX_CONCURRENT_PER_TENANT,
    ),
    maxPerMinutePerTenant: parseLimit(
      env.LOAD_SHED_MAX_PER_MINUTE_PER_TENANT,
      LOAD_SHED_DEFAULT_MAX_PER_MINUTE_PER_TENANT,
    ),
    landingMaxPerMinute: parseLimit(
      env.LOAD_SHED_LANDING_MAX_PER_MINUTE,
      LOAD_SHED_DEFAULT_LANDING_MAX_PER_MINUTE,
    ),
    botLanes: {
      search_engine: {
        maxConcurrent: parseLimit(
          env.LOAD_SHED_SEARCH_ENGINE_MAX_CONCURRENT,
          LOAD_SHED_DEFAULT_SEARCH_ENGINE_MAX_CONCURRENT,
        ),
        maxPerMinute: parseLimit(
          env.LOAD_SHED_SEARCH_ENGINE_MAX_PER_MINUTE,
          LOAD_SHED_DEFAULT_SEARCH_ENGINE_MAX_PER_MINUTE,
        ),
      },
      bot: {
        maxConcurrent: parseLimit(
          env.LOAD_SHED_BOT_MAX_CONCURRENT,
          LOAD_SHED_DEFAULT_BOT_MAX_CONCURRENT,
        ),
        maxPerMinute: parseLimit(
          env.LOAD_SHED_BOT_MAX_PER_MINUTE,
          LOAD_SHED_DEFAULT_BOT_MAX_PER_MINUTE,
        ),
      },
    },
  };
}

/** A path segment that is a locale (`es`, `zh-Hans`, `pt-BR`). */
const LOCALE = '[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?';

/**
 * The pages that build a full directory render: search results, a search
 * result's detail and a resource's original detail page, with or without a
 * locale prefix. RSC navigations use the same path (`?_rsc=` query).
 */
const LIMITED_PAGE = new RegExp(
  `^(?:/${LOCALE})?/(?:search(?:/[^/]+)?|details/original/[^/]+)/?$`,
);

export const LOAD_SHED_API_PATHS = ['/api/search-pins', '/api/v2-search'];

export function stripBasePath(pathname: string, basePath: string): string {
  if (!basePath) return pathname;
  if (pathname === basePath) return '/';
  return pathname.startsWith(`${basePath}/`)
    ? pathname.slice(basePath.length)
    : pathname;
}

/** `NEXT_PUBLIC_CUSTOM_BASE_PATH` as `/segment`, or '' when unset. */
export function normalizedBasePath(
  value: string | undefined = process.env.NEXT_PUBLIC_CUSTOM_BASE_PATH,
): string {
  return value ? `/${value.replace(/^\/+|\/+$/g, '')}` : '';
}

export type LoadShedRoute = 'page' | 'api';

/** Which limited route a pathname is, or null when it is not limited. */
export function loadShedRouteOf(
  pathname: string,
  basePath: string = normalizedBasePath(),
): LoadShedRoute | null {
  const path = stripBasePath(pathname, basePath);
  if (LOAD_SHED_API_PATHS.some((api) => path === api || path === `${api}/`)) {
    return 'api';
  }
  // `/api/search` would otherwise read as locale `api` + `/search`.
  if (path.startsWith('/api/') || path.startsWith('/_next/')) return null;
  return LIMITED_PAGE.test(path) ? 'page' : null;
}

/**
 * A page a landing-page crawl fetches, with or without a locale prefix: a
 * topic hub (`/{topic}`), a landing page (`/{topic}/{place}`), or the HTML
 * sitemap (`/sitemap`, `/sitemap/{topic}`). Shape only: an unknown path of
 * that shape counts too, though it is a 404.
 */
export function isLandingPath(
  pathname: string,
  basePath: string = normalizedBasePath(),
): boolean {
  const segments = stripBasePath(pathname, basePath).split('/').filter(Boolean);
  if (localeSet.has(segments[0])) segments.shift();
  if (segments.length < 1 || segments.length > 2) return false;
  if (segments[0] !== 'sitemap' && RESERVED_TOPIC_SLUGS.has(segments[0])) {
    return false;
  }
  return segments.every((segment) => SLUG_PATTERN.test(segment));
}

/**
 * Never limited for bots: the CMS and API routes (health checks, sign-in),
 * build assets a crawler needs to render a page, and robots.txt and the
 * sitemaps (a 429 on robots.txt makes Google stop crawling the site).
 */
const BOT_EXEMPT = /^\/(?:admin|api|_next|images|fonts|sitemaps)(?:\/|$)/;

/**
 * The last segment has a dot (`/robots.txt`). Not a regex: it runs on every
 * request, and one for this takes quadratic time on a long run of dots.
 */
function isFilePath(path: string): boolean {
  return path.lastIndexOf('.') > path.lastIndexOf('/');
}

/**
 * Which route a named bot's request is limited as, or null when it is not:
 * every page, not only the ones limited for people (`loadShedRouteOf`), so
 * new page types are covered without being listed here.
 */
export function botRouteOf(
  pathname: string,
  basePath: string = normalizedBasePath(),
): LoadShedRoute | null {
  const limited = loadShedRouteOf(pathname, basePath);
  if (limited) return limited;
  const path = stripBasePath(pathname, basePath);
  return BOT_EXEMPT.test(path) || isFilePath(path) ? null : 'page';
}

/** Only reads are limited; a POST (server action) is left alone. */
export function isLimitedMethod(method: string | undefined): boolean {
  return method === 'GET' || method === 'HEAD';
}
