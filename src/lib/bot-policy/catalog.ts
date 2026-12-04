import { categories as ARCJET_CATEGORIES } from '@arcjet/protocol/well-known-bots';

import { type BotCategoryId, type BotVerdict } from './categories';
import { ARCJET_CATEGORY_SEED, BOT_FACTS } from './catalog-data';

/**
 * The bot catalog: every Arcjet label (the SDK's `well-known-bots` list plus
 * the labels Arcjet returns that the SDK does not list yet) and the
 * robots.txt-only tokens, each in one of our categories. robots.txt and the
 * Arcjet verdicts are both derived from it (docs/bot-policy.md).
 */

export interface BotEntry {
  /** Arcjet label, e.g. `GOOGLE_CRAWLER`; for robots-only tokens a made-up id. */
  id: string;
  category: BotCategoryId;
  /** Arcjet's own categories (`CATEGORY:…`), shown as tags. */
  arcjetCategories: readonly string[];
  /** robots.txt user-agent tokens; empty when the bot has none. */
  robots: readonly string[];
  /** User-Agent substrings for the load limits: the robots tokens unless the catalog names others. */
  userAgents: readonly string[];
  /** Exception to the category default, kept by some presets. */
  defaultVerdict?: BotVerdict;
  robotsOnly: boolean;
  note?: string;
}

function arcjetCategoriesByBot(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [category, bots] of Object.entries(ARCJET_CATEGORIES)) {
    for (const bot of bots) {
      const list = out.get(bot);
      if (list) list.push(category);
      else out.set(bot, [category]);
    }
  }
  return out;
}

function seededCategory(arcjetCategories: readonly string[]): BotCategoryId {
  for (const [arcjet, ours] of ARCJET_CATEGORY_SEED) {
    if (arcjetCategories.includes(arcjet)) return ours;
  }
  return 'other';
}

function buildCatalog(): BotEntry[] {
  const byBot = arcjetCategoriesByBot();
  const ids = new Set<string>([...byBot.keys(), ...Object.keys(BOT_FACTS)]);
  const entries: BotEntry[] = [];
  for (const id of ids) {
    const facts = BOT_FACTS[id] ?? {};
    const arcjetCategories = byBot.get(id) ?? [];
    const robots = facts.robots ?? [];
    entries.push({
      id,
      category: facts.category ?? seededCategory(arcjetCategories),
      arcjetCategories,
      robots,
      userAgents: facts.userAgents ?? robots,
      ...(facts.defaultVerdict && { defaultVerdict: facts.defaultVerdict }),
      robotsOnly: facts.robotsOnly ?? false,
      ...(facts.note && { note: facts.note }),
    });
  }
  return entries.sort((a, b) => a.id.localeCompare(b.id));
}

/** Every bot, sorted by id. */
export const BOT_CATALOG: readonly BotEntry[] = buildCatalog();

const BY_ID = new Map(BOT_CATALOG.map((entry) => [entry.id, entry]));

/**
 * The catalog entry for an Arcjet label. A label we have never seen (Arcjet
 * added it after this SDK version) is an "Other identified bot".
 */
export function botEntry(id: string): BotEntry {
  return (
    BY_ID.get(id) ?? {
      id,
      category: 'other',
      arcjetCategories: [],
      robots: [],
      userAgents: [],
      robotsOnly: false,
    }
  );
}

/**
 * The `detectBot` allow list: every Arcjet category, so Arcjet identifies
 * and verifies bots but never denies a named one. Norse applies the
 * tenant's policy to the labels it returns (`applyBotPolicy`). Arcjet still
 * denies labels in no category (UNKNOWN_BOT, labels newer than the SDK);
 * the policy can let those through too.
 */
export const ARCJET_DETECT_BOT_ALLOW = Object.keys(
  ARCJET_CATEGORIES,
) as (keyof typeof ARCJET_CATEGORIES)[];

/**
 * Arcjet categories allowed on the print action (a printable directory is a
 * bulk export): the tenant policy applies too, so print can only be
 * stricter.
 */
const PRINT_ARCJET_CATEGORIES: readonly string[] = [
  'CATEGORY:SEARCH_ENGINE',
  'CATEGORY:PREVIEW',
];

/** Labels allowed on print whatever their category. */
const PRINT_ALWAYS_ALLOWED: readonly string[] = ['ARCJET_SIGNALS'];

export function isPrintAllowedBot(id: string): boolean {
  if (PRINT_ALWAYS_ALLOWED.includes(id)) return true;
  return botEntry(id).arcjetCategories.some((c) =>
    PRINT_ARCJET_CATEGORIES.includes(c),
  );
}
