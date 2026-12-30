// Context only Norse knows, sent to Norse-API on search and resource calls for the analytics events
// (ISS-2922, docs/analytics-context-headers.md). Edge-safe: the proxy imports it.
import type { ArcjetProtectResult } from '@/lib/arcjet';

/** Request headers the proxy sets for the render. Always overwritten, so a client can't forge them. */
export const SURFACE_REQUEST_HEADER = 'x-norse-surface';
export const WIDGET_ID_REQUEST_HEADER = 'x-norse-widget-id';
export const UTM_SOURCE_REQUEST_HEADER = 'x-norse-utm-source';
export const REFERRER_HOST_REQUEST_HEADER = 'x-norse-referrer-host';

export const ANALYTICS_CONTEXT_REQUEST_HEADERS = [
  SURFACE_REQUEST_HEADER,
  WIDGET_ID_REQUEST_HEADER,
  UTM_SOURCE_REQUEST_HEADER,
  REFERRER_HOST_REQUEST_HEADER,
] as const;

/** `surface` in the event contract; `api` is set by Norse-API, never by Norse. */
export type NorseSurface = 'website' | 'widget';

/** Longest `utm_source` sent on; longer values are cut. Norse-API stores it as an open string. */
export const UTM_SOURCE_MAX_LENGTH = 100;
/** Longest `widgetId` the event contract accepts; a longer one is left out, not cut to another id. */
export const WIDGET_ID_MAX_LENGTH = 128;
/** Longest DNS name. */
const HOST_MAX_LENGTH = 253;

export type AnalyticsRequestContext = {
  surface: NorseSurface;
  /** The `widgetId` of the page URL, when the surface is `widget`. */
  widgetId?: string;
  utmSource?: string;
  referrerHost?: string;
};

/** `widget` when the page URL carries a `widgetId` (an arrival from a tenant's widget), else `website`. */
export function surfaceOf(search: URLSearchParams): NorseSurface {
  return search.get('widgetId')?.trim() ? 'widget' : 'website';
}

/** `widgetId` of the page URL, trimmed; undefined when empty or longer than `WIDGET_ID_MAX_LENGTH`. */
export function widgetIdOf(search: URLSearchParams): string | undefined {
  const value = search.get('widgetId')?.trim();
  return value && value.length <= WIDGET_ID_MAX_LENGTH ? value : undefined;
}

/** `utm_source` of the page URL, trimmed and cut to `UTM_SOURCE_MAX_LENGTH`; undefined when empty. */
export function utmSourceOf(search: URLSearchParams): string | undefined {
  const value = search.get('utm_source')?.trim();
  return value ? value.slice(0, UTM_SOURCE_MAX_LENGTH) : undefined;
}

const hostnameOf = (host: string) =>
  host.trim().toLowerCase().split(':')[0].replace(/\.$/, '');

const withoutWww = (hostname: string) => hostname.replace(/^www\./, '');

/**
 * Host of the site that sent the visitor here: the `Referer` host when it is another site, never a full URL.
 * Undefined for no or a malformed `Referer`, a non-http(s) one, and the page's own host (with or without
 * `www.`), so navigations inside Norse send none: a client-side navigation's `Referer` is the page it left.
 */
export function referrerHostOf(
  referer: string | null | undefined,
  ownHost: string,
): string | undefined {
  if (!referer) return undefined;
  let url: URL;
  try {
    url = new URL(referer);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
  const hostname = hostnameOf(url.hostname);
  if (!hostname || hostname.length > HOST_MAX_LENGTH) return undefined;
  if (withoutWww(hostname) === withoutWww(hostnameOf(ownHost)))
    return undefined;
  return hostname;
}

/** Everything the proxy reads from one request. */
export function analyticsRequestContextOf(input: {
  search: string;
  referer: string | null;
  host: string;
}): AnalyticsRequestContext {
  const params = new URLSearchParams(input.search);
  return {
    surface: surfaceOf(params),
    widgetId: widgetIdOf(params),
    utmSource: utmSourceOf(params),
    referrerHost: referrerHostOf(input.referer, input.host),
  };
}

/**
 * The context of a browser call to one of Norse's own routes (`/api/v2-search`), which the proxy does not
 * run on: surface, widget id and `utm_source` from the page that made the call, its `Referer` (a same-origin fetch
 * sends the full page URL). A `Referer` from another host, or none, gives `website` and nothing else. No
 * referring site: the page's own arrival is not known here, as on any navigation inside the site.
 */
export function pageCallContextOf(
  referer: string | null,
  host: string,
): AnalyticsRequestContext {
  let url: URL;
  try {
    url = new URL(referer ?? '');
  } catch {
    return { surface: 'website' };
  }
  if (withoutWww(hostnameOf(url.hostname)) !== withoutWww(hostnameOf(host))) {
    return { surface: 'website' };
  }
  const params = url.searchParams;
  return {
    surface: surfaceOf(params),
    widgetId: widgetIdOf(params),
    utmSource: utmSourceOf(params),
  };
}

/**
 * Proxy, before `i18nRouter` (which copies the request headers for the render): removes any client-sent
 * `x-norse-surface`, `x-norse-widget-id`, `x-norse-utm-source` and `x-norse-referrer-host`, then sets
 * them from the request.
 */
export function setAnalyticsContextRequestHeaders(
  headers: Headers,
  context: AnalyticsRequestContext,
): void {
  for (const name of ANALYTICS_CONTEXT_REQUEST_HEADERS) headers.delete(name);
  headers.set(SURFACE_REQUEST_HEADER, context.surface);
  if (context.widgetId) {
    headers.set(WIDGET_ID_REQUEST_HEADER, encodeHeaderValue(context.widgetId));
  }
  if (context.utmSource) {
    headers.set(
      UTM_SOURCE_REQUEST_HEADER,
      encodeHeaderValue(context.utmSource),
    );
  }
  if (context.referrerHost) {
    headers.set(REFERRER_HOST_REQUEST_HEADER, context.referrerHost);
  }
}

/**
 * A free-text value (`utm_source` or `widgetId`, typed by anyone into a URL) as a header value: always
 * percent-encoded, so any character (non-ASCII, `\r\n`) is safe in a header and the receiver always
 * decodes, with no guess whether a value was encoded. `x-norse-utm-source`, `x-norse-widget-id` and
 * Norse-API's `x-utm-source` and `x-widget-id` are all encoded.
 */
export function encodeHeaderValue(value: string): string {
  return encodeURIComponent(value);
}

/** The original value of an `encodeHeaderValue` header; undefined when missing or not valid encoding. */
export function decodeHeaderValue(
  value: string | null | undefined,
): string | undefined {
  if (!value) return undefined;
  try {
    return decodeURIComponent(value) || undefined;
  } catch {
    return undefined;
  }
}

/** What the render reads back; a missing or unknown surface is `website`. */
export function readAnalyticsRequestContext(
  headers: Pick<Headers, 'get'>,
): AnalyticsRequestContext {
  return {
    surface:
      headers.get(SURFACE_REQUEST_HEADER) === 'widget' ? 'widget' : 'website',
    widgetId: decodeHeaderValue(headers.get(WIDGET_ID_REQUEST_HEADER)),
    utmSource: decodeHeaderValue(headers.get(UTM_SOURCE_REQUEST_HEADER)),
    referrerHost: headers.get(REFERRER_HOST_REQUEST_HEADER) || undefined,
  };
}

/** `x-bot-verdict` values (an open string in the event contract). */
export type BotVerdictHeader = 'allow' | 'bot' | 'challenge' | 'error';

/** Allowed "bots" that are not crawlers: `ARCJET_SIGNALS` marks a browser that passed Arcjet's checks. */
const NOT_A_CRAWLER = new Set(['ARCJET_SIGNALS']);

/**
 * Norse's Arcjet verdict for `x-bot-verdict`, from a decision that was awaited before the page rendered
 * (an enforced host). `allow`: nothing bot-like; `bot`: a crawler the tenant's bot policy allows, such as
 * Googlebot (reports count only people); `challenge`: Arcjet asked for a challenge; `error`: Arcjet gave no
 * decision and the request was served anyway. Undefined when there was no decision to report (no
 * `ARCJET_KEY`, MBOA without a client IP). A denied request never reaches a search.
 */
export function botVerdictOf(
  result: ArcjetProtectResult,
): BotVerdictHeader | undefined {
  switch (result.conclusion) {
    case 'ALLOW':
      return result.allowedBots?.some((bot) => !NOT_A_CRAWLER.has(bot))
        ? 'bot'
        : 'allow';
    case 'CHALLENGE':
      return 'challenge';
    case 'DENY':
    case 'DENIED_NOT_ENFORCED':
      return 'bot';
    case 'ERROR':
    case 'THREW':
      return 'error';
    case 'SKIPPED':
    case 'NO_CLIENT_IP':
      return undefined;
  }
}
