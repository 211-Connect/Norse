import { BOT_CATALOG } from './catalog';

/**
 * The catalog bot a User-Agent header names, for the load limits
 * (docs/load-shedding.md). They run before Arcjet, so they can't use its
 * verified labels: this is a plain case-insensitive substring match against
 * the catalog's User-Agent tokens, longest token first (`Googlebot-Image`
 * before `Googlebot`). It can be faked; the load limits cap all bot buckets
 * together for that reason. Bots without a token are not matched and count
 * as ordinary traffic.
 */

interface Token {
  needle: string;
  bot: string;
}

function buildTokens(): Token[] {
  const tokens: Token[] = [];
  const seen = new Set<string>();
  for (const entry of BOT_CATALOG) {
    if (entry.robotsOnly) continue;
    for (const token of entry.userAgents) {
      const needle = token.toLowerCase();
      // A token shared by several labels maps to the first (sorted by id).
      if (seen.has(needle)) continue;
      seen.add(needle);
      tokens.push({ needle, bot: entry.id });
    }
  }
  return tokens.sort((a, b) => b.needle.length - a.needle.length);
}

const TOKENS = buildTokens();

/** Max User-Agent length examined; longer headers are cut. */
const MAX_USER_AGENT = 512;

/** The bot label a User-Agent names, or undefined. */
export function botOfUserAgent(
  userAgent: string | null | undefined,
): string | undefined {
  if (!userAgent) return undefined;
  const ua = userAgent.slice(0, MAX_USER_AGENT).toLowerCase();
  for (const { needle, bot } of TOKENS) {
    if (ua.includes(needle)) return bot;
  }
  return undefined;
}
