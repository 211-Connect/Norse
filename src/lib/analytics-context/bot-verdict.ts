import { cache } from 'react';

import type { BotVerdictHeader } from './context';

/**
 * The Arcjet verdict of the decision this request waited for, per request (React `cache`). Its own module,
 * so code that sends Norse-API calls reads it without loading the Arcjet SDK.
 */
const awaitedDecision = cache((): { verdict?: BotVerdictHeader } => ({}));

/** `arcjet-page.ts`, for a decision awaited before the page rendered (an enforced host). */
export function setRequestBotVerdict(verdict: BotVerdictHeader | undefined) {
  awaitedDecision().verdict = verdict;
}

/**
 * `x-bot-verdict` for this request's Norse-API calls (ISS-2922, docs/analytics-context-headers.md): set only
 * on an enforced host, where the decision is awaited before the page fetches anything. Undefined on
 * observe-only hosts (they decide in `after()`, once Norse-API has been called), for the e2e bypass and when
 * Arcjet gave no decision to report.
 */
export function requestBotVerdict(): BotVerdictHeader | undefined {
  return awaitedDecision().verdict;
}
