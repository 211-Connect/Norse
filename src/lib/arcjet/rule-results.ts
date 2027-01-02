import type { ArcjetDecision } from '@arcjet/next';

import { crawlersOf } from '@/lib/bot-policy/crawlers';

import type { ArcjetRequestContext } from './request';
import { NO_USER_AGENT_FILTER } from './rules';
import type { ArcjetRequestLike } from './types';

/**
 * Per-rule results of one decision, under stable names, for the
 * `norse.arcjet.rule_results` counter and the `rule_results` field of
 * `arcjet_decision` records. See docs/bot-protection.md ("Rules").
 *
 * Two kinds of rule:
 * - Arcjet rules (`rules.ts`), read from `decision.results`.
 * - Code rules, evaluated here from the decision and the request. They use
 *   data Arcjet filters cannot: `ip.src.*` is undetermined in an SDK filter
 *   (it is evaluated before the Decide API call), and Arcjet never receives
 *   the query string or the session cookie.
 *
 * Only `match`, `undetermined` and `error` are reported; `no_match` is the
 * rest of `norse.arcjet.decisions`.
 */

export type RuleName =
  | 'rate_limit'
  | 'print_rate_limit'
  | 'bot'
  | 'shield'
  | 'no_ua'
  | 'filter'
  | 'unknown'
  | CodeRuleName;

export type CodeRuleName = 'spoofed_bot' | 'direct_search' | 'hosting_browser';

export type RuleMode = 'LIVE' | 'DRY_RUN';

export type RuleOutcome = 'match' | 'undetermined' | 'error';

export interface RuleResult {
  rule: RuleName;
  mode: RuleMode;
  outcome: RuleOutcome;
}

/**
 * Modes of the code rules. A LIVE match denies the request like an Arcjet
 * denial (403 on an enforced host, logged elsewhere).
 */
export const CODE_RULE_MODES: Record<CodeRuleName, RuleMode> = {
  spoofed_bot: 'DRY_RUN',
  direct_search: 'DRY_RUN',
  hosting_browser: 'DRY_RUN',
};

function arcjetRuleName(result: ArcjetDecision['results'][number]): RuleName {
  const { reason } = result;
  if (reason.isRateLimit()) {
    // The only DRY_RUN rate limit is the per-visitor print limit.
    return result.state === 'DRY_RUN' ? 'print_rate_limit' : 'rate_limit';
  }
  if (reason.isBot()) return 'bot';
  if (reason.isShield()) return 'shield';
  if (reason.isFilter()) {
    const expressions = [
      ...reason.matchedExpressions,
      ...reason.undeterminedExpressions,
    ];
    return expressions.includes(NO_USER_AGENT_FILTER) ? 'no_ua' : 'filter';
  }
  // An error reason does not say which rule failed.
  return 'unknown';
}

/** Results of the Arcjet rules that matched, were undetermined or failed. */
export function arcjetRuleResults(decision: ArcjetDecision): RuleResult[] {
  const out: RuleResult[] = [];
  for (const result of decision.results) {
    if (result.state === 'NOT_RUN') continue;
    let outcome: RuleOutcome | undefined;
    if (result.conclusion === 'DENY') outcome = 'match';
    else if (result.conclusion === 'ERROR') outcome = 'error';
    else if (
      result.reason.isFilter() &&
      result.reason.undeterminedExpressions.length > 0
    ) {
      outcome = 'undetermined';
    }
    if (!outcome) continue;
    out.push({
      rule: arcjetRuleName(result),
      mode: result.state === 'DRY_RUN' ? 'DRY_RUN' : 'LIVE',
      outcome,
    });
  }
  return out;
}

export interface CodeRuleInput {
  decision: ArcjetDecision;
  request: ArcjetRequestLike;
  context: Pick<
    ArcjetRequestContext,
    'method' | 'queryKeys' | 'clientReturning'
  >;
  route?: string;
  /**
   * MBOA internal traffic (`ipSrc` is the State network hop): no IP
   * reputation, so `hosting_browser` does not apply.
   */
  internal: boolean;
}

/** An allowed bot other than ARCJET_SIGNALS (a Signals flag, not a bot). */
function hasNamedBot(decision: ArcjetDecision): boolean {
  for (const result of decision.results) {
    if (!result.reason.isBot()) continue;
    if (crawlersOf(result.reason.allowed).length) return true;
  }
  return false;
}

function isSpoofedBot(decision: ArcjetDecision): boolean {
  return decision.results.some((r) => r.reason.isBot() && r.reason.spoofed);
}

/**
 * A search with a query, loaded directly: no referer, `sec-fetch-site:
 * none`, no session cookie. Real visitors reach a search from the site's
 * form (same-origin, referer) or from a search engine (cross-site, referer).
 * 98% of the traffic allowed on pprs.doh.wa.gov had this shape (6h sample,
 * 2026-12-01). Also matches a search link opened from an email or SMS app.
 */
function isDirectSearch({
  decision,
  request,
  context,
  route,
}: CodeRuleInput): boolean {
  return (
    route === 'search' &&
    context.method === 'GET' &&
    context.queryKeys.length > 0 &&
    context.clientReturning === false &&
    request.headers.get('sec-fetch-site') === 'none' &&
    !request.headers.get('referer') &&
    !hasNamedBot(decision)
  );
}

function hasIpData(decision: ArcjetDecision): boolean {
  return decision.ip.hasCountry() || decision.ip.hasASN();
}

/**
 * A browser on a hosting network: Arcjet's recommended rule
 * (`ip.src.hosting and not ip.src.crawler and not ip.src.relay and
 * len(http.request.headers["sec-fetch-mode"]) gt 0`), evaluated on the
 * Decide API's IP details. "Not a crawler" is "no allowed bot". The mn.gov
 * proxy (Azure) is never the IP evaluated: it is a trusted proxy
 * (`ARCJET_PROXIES`), so Arcjet uses the visitor's IP behind it.
 */
function hostingBrowserOutcome(input: CodeRuleInput): RuleOutcome | undefined {
  const { decision, request } = input;
  if (input.internal) return undefined;
  if (!hasIpData(decision)) {
    // No Decide API answer (a local denial): nothing to decide.
    return decision.isDenied() ? undefined : 'undetermined';
  }
  const match =
    decision.ip.isHosting() &&
    !decision.ip.isRelay() &&
    Boolean(request.headers.get('sec-fetch-mode')) &&
    !hasNamedBot(decision);
  return match ? 'match' : undefined;
}

/**
 * Results of the code rules. Call only for a decision the Decide API
 * answered or Arcjet denied locally, never for an ERROR decision.
 */
export function codeRuleResults(
  input: CodeRuleInput,
  modes: Record<CodeRuleName, RuleMode> = CODE_RULE_MODES,
): RuleResult[] {
  const out: RuleResult[] = [];
  const add = (rule: CodeRuleName, outcome: RuleOutcome | undefined) => {
    if (outcome) out.push({ rule, mode: modes[rule], outcome });
  };
  add('spoofed_bot', isSpoofedBot(input.decision) ? 'match' : undefined);
  add('direct_search', isDirectSearch(input) ? 'match' : undefined);
  add('hosting_browser', hostingBrowserOutcome(input));
  return out;
}

/** A LIVE code rule matched: the request is denied. */
export function isCodeRuleDenial(results: readonly RuleResult[]): boolean {
  return results.some(
    (r) =>
      r.mode === 'LIVE' &&
      r.outcome === 'match' &&
      (r.rule === 'spoofed_bot' ||
        r.rule === 'direct_search' ||
        r.rule === 'hosting_browser'),
  );
}

/**
 * Evidence that a request came from a person, for the false-positive check
 * of a rule: `signals` (the `aj_signals` cookie), `returning` (our session
 * cookie), `same_origin` (navigation inside the site), else `none`.
 */
export type HumanHint = 'signals' | 'returning' | 'same_origin' | 'none';

export function humanHintOf(input: {
  ajSignalsPresent: boolean;
  clientReturning?: boolean;
  secFetchSite: string | null;
}): HumanHint {
  if (input.ajSignalsPresent) return 'signals';
  if (input.clientReturning) return 'returning';
  if (input.secFetchSite === 'same-origin') return 'same_origin';
  return 'none';
}

/** `rule:mode:outcome`, comma-joined, for the `arcjet_decision` record. */
export function formatRuleResults(results: readonly RuleResult[]): string {
  return results.map((r) => `${r.rule}:${r.mode}:${r.outcome}`).join(',');
}
