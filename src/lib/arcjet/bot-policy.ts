import type { ArcjetDecision } from '@arcjet/next';

import {
  type BotVerdict,
  DEFAULT_BOT_VERDICT,
  isPrintAllowedBot,
} from '@/lib/bot-policy';

/**
 * The tenant's bot policy applied to one Arcjet decision
 * (docs/bot-policy.md). Arcjet's `detectBot` allows every category, so it
 * names bots without denying them; this decides which named bots are
 * denied. Arcjet's own bot denials (UNKNOWN_BOT, labels in no category) are
 * re-decided here too, so a tenant can allow them.
 */
export interface BotPolicyOutcome {
  /** Every bot label the live bot rules identified, allowed or denied. */
  identified: string[];
  /** Labels the policy denies. */
  denied: string[];
  /** Labels the policy allows. */
  allowed: string[];
  /** A live non-bot rule (rate limit, filter, shield) denied the request. */
  otherRuleDenied: boolean;
}

export function applyBotPolicy(
  decision: ArcjetDecision,
  verdictOf: (bot: string) => BotVerdict = DEFAULT_BOT_VERDICT,
  route?: string,
): BotPolicyOutcome {
  const identified = new Set<string>();
  let otherRuleDenied = false;

  for (const result of decision.results) {
    if (result.state === 'DRY_RUN' || result.state === 'NOT_RUN') continue;
    if (result.reason.isBot()) {
      for (const bot of result.reason.allowed) identified.add(bot);
      for (const bot of result.reason.denied) identified.add(bot);
    } else if (result.conclusion === 'DENY') {
      otherRuleDenied = true;
    }
  }

  // The concluding reason too: a cached decision carries it but no per-rule
  // results.
  if (decision.reason.isBot()) {
    for (const bot of decision.reason.allowed) identified.add(bot);
    for (const bot of decision.reason.denied) identified.add(bot);
  } else if (decision.results.length === 0 && decision.isDenied()) {
    otherRuleDenied = true;
  }

  const denied: string[] = [];
  const allowed: string[] = [];
  for (const bot of identified) {
    const deny =
      verdictOf(bot) === 'deny' ||
      (route === 'print' && !isPrintAllowedBot(bot));
    (deny ? denied : allowed).push(bot);
  }
  return { identified: [...identified], denied, allowed, otherRuleDenied };
}

/** The policy (or another live rule) denies the request. */
export function isPolicyDenied(outcome: BotPolicyOutcome): boolean {
  return outcome.otherRuleDenied || outcome.denied.length > 0;
}
