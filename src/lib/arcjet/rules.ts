import { detectBot, filter, shield, slidingWindow } from '@arcjet/next';

/**
 * Bots allowed through `detectBot`, by name. The only category is MONITOR:
 * a new bot Arcjet files under any other category (e.g. Exa, Azure AI
 * Searchbot under SEARCH_ENGINE) is denied until it is named here. Arcjet denies a request
 * when ANY of its labels is unallowed, so a bot carrying two labels needs
 * both named. A client that only copies a bot's user agent is caught by the
 * `spoofed_bot` rule (`rule-results.ts`), not by this list.
 */
export const ARCJET_ALLOWED_BOTS = [
  // Search engines.
  'GOOGLE_CRAWLER',
  'GOOGLE_CRAWLER_MOBILE',
  'GOOGLE_CRAWLER_IMAGE',
  // Search Console URL inspection.
  'GOOGLE_INSPECTION_TOOL',
  'BING_CRAWLER',
  'APPLE_CRAWLER',
  'DUCKDUCKGO_CRAWLER',
  'YANDEX_CRAWLER',
  'QWANT_CRAWLER',
  'NAVER_CRAWLER',
  'BAIDU_CRAWLER',
  'AMAZON_SEARCHBOT',
  // Google Ads landing-page checks (ISS-2888). Only in CATEGORY:ADVERTISING
  // and CATEGORY:GOOGLE, so they must be named; the whole ADVERTISING
  // category would also let in AHREFS_SITE_AUDIT and third-party ad bots.
  // Denying them gets a tenant's ads disapproved (PA211: 9,312 blocked in 11
  // days). AdsBot ignores `User-agent: *` in robots.txt.
  'GOOGLE_ADSBOT',
  'GOOGLE_ADSBOT_MOBILE',
  'GOOGLE_ADWORDS',
  // Link previews. Verified Meta requests carry META_WEBINDEXER and
  // FACEBOOK_CRAWLER together.
  'FACEBOOK_CRAWLER',
  'FACEBOOK_SHARE_CRAWLER',
  'META_WEBINDEXER',
  'IMESSAGE_PREVIEW',
  // Android Messages previews of links sent by SMS; carries
  // IMESSAGE_PREVIEW too.
  'GOOGLE_MESSAGES',
  'WHATSAPP_CRAWLER',
  'SLACK_CRAWLER',
  'LINKEDIN_CRAWLER',
  'SKYPE_PREVIEW',
  'TWITTER_CRAWLER',
  // AI assistants fetching a page for a person who asked them (ISS-1728,
  // ISS-2305).
  'OPENAI_CRAWLER_USER',
  'ANTHROPIC_CRAWLER_USER',
  'PERPLEXITY_USER',
  'DUCKASSIST_BOT',
  // AI search indexers.
  'OPENAI_CRAWLER_SEARCH',
  'ANTHROPIC_CRAWLER_SEARCH',
  'PERPLEXITY_CRAWLER',
  // AI training crawlers.
  'OPENAI_CRAWLER',
  'ANTHROPIC_CRAWLER',
  'AMAZON_CRAWLER',
  // Uptime monitors (MBOA requirement).
  'CATEGORY:MONITOR',
  // State of Minnesota's accessibility scanner reaching MBOA via the mn.gov
  // proxy (MBOA requirement, ISS-1737).
  'SITEIMPROVE_CRAWLER',
  // PageSpeed Insights / Lighthouse, for SEO baselines.
  'GOOGLE_LIGHTHOUSE',
  // Advanced Signals (the browser script's `aj_signals` cookie). Allowed at
  // first so signal-based denials show up as `allowed_bots` in our records
  // without blocking anyone; remove once the data shows few false positives.
  'ARCJET_SIGNALS',
] as const;

/**
 * ISS-1744: a request with no User-Agent cannot be evaluated by the bot rule
 * and otherwise ends as CONCLUSION_ERROR (fail-open). No real browser sends
 * an empty User-Agent, so the rule is LIVE: Arcjet denies it locally,
 * without a Decide API call.
 */
export const NO_USER_AGENT_FILTER =
  'len(http.request.headers["user-agent"]) eq 0' as const;

/** Requests one client IP may make per minute (`ARCJET_RATE_LIMIT_PER_MINUTE`). */
export const ARCJET_DEFAULT_RATE_LIMIT_PER_MINUTE = 60;

/**
 * `ARCJET_RATE_LIMIT_PER_MINUTE` as a non-negative integer; `0` turns the
 * rate limit off. Anything else falls back to the default.
 */
export function parseRateLimitPerMinute(value: string | undefined): number {
  if (value === undefined || value.trim() === '') {
    return ARCJET_DEFAULT_RATE_LIMIT_PER_MINUTE;
  }
  const max = Number(value);
  return Number.isInteger(max) && max >= 0
    ? max
    : ARCJET_DEFAULT_RATE_LIMIT_PER_MINUTE;
}

/**
 * Per-IP rate limit: a sliding 60-second window per client IP (Arcjet's
 * default fingerprint, `ip.src`), counted by Arcjet's Decide API in the
 * same call as the bot check. LIVE: on an enforced host a client over the
 * limit gets the 403; on an observe-only host the denial is only logged and
 * counted. Once a client is limited, the SDK caches the denial locally for
 * the TTL Arcjet sets, so its next requests are denied without a call.
 * No exemption for allowed crawlers: they spread requests over many IPs.
 */
function rateLimitRules(maxPerMinute: number) {
  if (maxPerMinute <= 0) return [];
  return [slidingWindow({ mode: 'LIVE', interval: 60, max: maxPerMinute })];
}

/** The rule set passed to `arcjet()`; exported so tests can inspect it. */
export function buildArcjetRules(
  maxPerMinute: number = parseRateLimitPerMinute(
    process.env.ARCJET_RATE_LIMIT_PER_MINUTE,
  ),
) {
  return [
    ...rateLimitRules(maxPerMinute),
    detectBot({
      mode: 'LIVE',
      allow: [...ARCJET_ALLOWED_BOTS],
    }),
    filter({
      mode: 'LIVE',
      deny: [NO_USER_AGENT_FILTER],
    }),
    // Attack-pattern detection (injection-style payloads), recommended by
    // Arcjet support for the 25 Nov 2026 requests. DRY_RUN until the
    // `shield` rule results show no real visitors.
    shield({ mode: 'DRY_RUN' }),
  ];
}

/**
 * Bots allowed on the print action: search engines and link previews only.
 * AI assistants and unknown bots are denied (a printable directory is a bulk
 * export). `ARCJET_SIGNALS` stays allowed while Advanced Signals is observed.
 */
export const PRINT_ALLOWED_BOTS = [
  'CATEGORY:SEARCH_ENGINE',
  'CATEGORY:PREVIEW',
  'ARCJET_SIGNALS',
] as const;

/** Custom characteristic for per-visitor limits: a hashed session id. */
export const VISITOR_CHARACTERISTIC = 'norse_visitor' as const;

/**
 * Print calls per visitor. IPs rotate, so the key is the hashed session
 * cookie (`norse_visitor`), not the IP. DRY_RUN until the dry-run matches
 * show where real use ends.
 */
export const PRINT_RATE_LIMIT = { interval: '10m', max: 20 } as const;

/** Rules added on top of the base rules for one route (`aj.withRule`). */
export function routeRules(route: string) {
  if (route !== 'print') return [];
  return [
    ...detectBot({
      mode: 'LIVE',
      allow: [...PRINT_ALLOWED_BOTS],
    }),
    ...slidingWindow({
      mode: 'DRY_RUN',
      interval: PRINT_RATE_LIMIT.interval,
      max: PRINT_RATE_LIMIT.max,
      characteristics: [VISITOR_CHARACTERISTIC],
    }),
  ];
}
