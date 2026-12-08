import { BOT_CATALOG } from './catalog';
import type { BotVerdict } from './categories';

/**
 * robots.txt user agents told to stay away entirely, from the same verdicts
 * Arcjet enforces. A token shared by several labels (Googlebot is
 * GOOGLE_CRAWLER and GOOGLE_CRAWLER_MOBILE) is disallowed only when every
 * one of them is denied: robots.txt can't tell them apart, and Arcjet still
 * denies the denied label.
 */
export function disallowedRobotsAgents(
  verdictOf: (bot: string) => BotVerdict,
): string[] {
  const byToken = new Map<string, boolean>();
  for (const entry of BOT_CATALOG) {
    if (!entry.robots.length) continue;
    const denied = verdictOf(entry.id) === 'deny';
    for (const token of entry.robots) {
      byToken.set(token, (byToken.get(token) ?? true) && denied);
    }
  }
  return [...byToken]
    .filter(([, denied]) => denied)
    .map(([token]) => token)
    .sort((a, b) => a.localeCompare(b));
}

/**
 * The `&amp;` crawl trap (ISS-2307, `src/lib/crawl-trap.ts`): a query key
 * starting with `amp;`, after `?` or after a separator `&`. A value never
 * matches: a real `&` or `;` inside a value is percent-encoded. The edge
 * answers these with 410 anyway; this keeps polite crawlers from asking.
 */
export const CRAWL_TRAP_DISALLOW = ['/*?amp;', '/*&amp;', '/*?AMP;', '/*&AMP;'];

export interface RobotsRule {
  userAgent: string | string[];
  allow?: string | string[];
  disallow?: string | string[];
  crawlDelay?: number;
}

/**
 * robots.txt rules for a host search engines may index: one group naming
 * every denied bot, then `User-agent: *`. AdsBot ignores `*` but obeys a
 * group that names it, so a tenant that denies ads verification still
 * reaches it.
 */
export function indexableRobotsRulesFor(
  verdictOf: (bot: string) => BotVerdict,
): RobotsRule[] {
  const denied = disallowedRobotsAgents(verdictOf);
  return [
    ...(denied.length ? [{ userAgent: denied, disallow: '/' }] : []),
    {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/admin/', ...CRAWL_TRAP_DISALLOW],
      crawlDelay: 10,
    },
  ];
}

/** robots.txt text for the admin preview (same format Next.js writes). */
export function renderRobotsTxt(rules: RobotsRule[]): string {
  const lines: string[] = [];
  const list = (v: string | string[] | undefined) =>
    v === undefined ? [] : Array.isArray(v) ? v : [v];
  for (const rule of rules) {
    for (const agent of list(rule.userAgent))
      lines.push(`User-Agent: ${agent}`);
    for (const path of list(rule.allow)) lines.push(`Allow: ${path}`);
    for (const path of list(rule.disallow)) lines.push(`Disallow: ${path}`);
    if (rule.crawlDelay !== undefined) {
      lines.push(`Crawl-delay: ${rule.crawlDelay}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}
