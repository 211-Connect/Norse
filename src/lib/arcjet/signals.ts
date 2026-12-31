/**
 * Request signals for `norse.arcjet.request_signals` and the `client_class`
 * and `signal_count` labels of `norse.arcjet.decisions`. Exact counts of the
 * header patterns that the `arcjet_decision` records only sample, so a new
 * bot pattern is a PromQL query, not a code change. See
 * docs/observability.md ("Request signals").
 */

import { crawlersOf } from '@/lib/bot-policy/crawlers';

/** Every signal, a fixed list: it is a metric label. */
export const REQUEST_SIGNALS = [
  // computeHeaderChecks (features.ts)
  'ua_ch_version_mismatch',
  'ua_ch_platform_mismatch',
  'chromium_brand_with_chrome_ua',
  'headless',
  'browser_ua_without_sec_fetch',
  'browser_ua_without_accept_language',
  'referer_path_empty',
  'referer_with_fetch_site_none',
  // requestSignals
  'echoed_cache_control',
  'direct_navigation',
  'returning',
  'aj_signals',
] as const;

export type RequestSignal = (typeof REQUEST_SIGNALS)[number];

/** Evidence of a person: counted, but not in `signal_count`. */
const HUMAN_SIGNALS: ReadonlySet<RequestSignal> = new Set([
  'returning',
  'aj_signals',
]);

/** Directives only a response carries; a browser never sends them. */
const RESPONSE_ONLY_CACHE_DIRECTIVES = new Set([
  'public',
  'private',
  's-maxage',
  'must-revalidate',
  'proxy-revalidate',
  'stale-while-revalidate',
]);

/** A request `cache-control` with a response-only directive. */
export function isEchoedCacheControl(value: string | null): boolean {
  if (!value) return false;
  return value
    .split(',')
    .some((part) =>
      RESPONSE_ONLY_CACHE_DIRECTIVES.has(
        part.split('=')[0].trim().toLowerCase(),
      ),
    );
}

/**
 * The signals of one request: the header checks plus the request-level
 * signals. `checks` is `computeHeaderChecks` output.
 */
export function requestSignals(input: {
  headers: Pick<Headers, 'get'>;
  checks: readonly string[];
  clientReturning?: boolean;
  ajSignalsPresent: boolean;
}): RequestSignal[] {
  const { headers } = input;
  const out = input.checks.filter((c): c is RequestSignal =>
    (REQUEST_SIGNALS as readonly string[]).includes(c),
  );
  if (isEchoedCacheControl(headers.get('cache-control'))) {
    out.push('echoed_cache_control');
  }
  if (headers.get('sec-fetch-site') === 'none' && !headers.get('referer')) {
    out.push('direct_navigation');
  }
  if (input.clientReturning) out.push('returning');
  if (input.ajSignalsPresent) out.push('aj_signals');
  return out;
}

export type SignalCount = '0' | '1' | '2' | '3+';

/** Bot signals on one request, bucketed; human signals are left out. */
export function signalCountOf(signals: readonly RequestSignal[]): SignalCount {
  const n = signals.filter((s) => !HUMAN_SIGNALS.has(s)).length;
  return n >= 3 ? '3+' : (String(n) as SignalCount);
}

export type ClientClass =
  'allowed_bot' | 'denied_bot' | 'unidentified' | 'unknown';

/**
 * What Arcjet said the client is. `unknown`: no decision to read (failed,
 * skipped, no client IP). `ARCJET_SIGNALS` is a Signals flag, not a bot. A
 * rate-limited or filtered request without a denied bot is `unidentified`.
 */
export function clientClassOf(result: {
  conclusion: string;
  allowedBots?: readonly string[];
  deniedBots?: readonly string[];
}): ClientClass {
  if (
    result.conclusion !== 'ALLOW' &&
    result.conclusion !== 'CHALLENGE' &&
    result.conclusion !== 'DENY' &&
    result.conclusion !== 'DENIED_NOT_ENFORCED'
  ) {
    return 'unknown';
  }
  if (result.deniedBots?.length) return 'denied_bot';
  if (crawlersOf(result.allowedBots).length) return 'allowed_bot';
  return 'unidentified';
}
