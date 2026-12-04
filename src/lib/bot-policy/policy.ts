import {
  BOT_CATEGORIES,
  BOT_CATEGORY_IDS,
  type BotCategoryId,
  type BotVerdict,
  botCategory,
  isBotCategoryId,
} from './categories';
import { ALWAYS_DEFAULT_EXCEPTIONS } from './catalog-data';
import { type BotEntry, botEntry } from './catalog';

/**
 * A tenant's bot policy: a preset, then category overrides, then bot
 * overrides (docs/bot-policy.md). Only the tenant's choices are stored
 * (`tenants.seo.botPolicy`); the effective verdict is resolved per request,
 * so tenants on the Default preset follow a revised default.
 */

export const BOT_POLICY_PRESETS = [
  'default',
  'allow_all_identified',
  'search_engines_only',
  'no_ai_training',
  'no_ai',
] as const;

export type BotPolicyPreset = (typeof BOT_POLICY_PRESETS)[number];

export const BOT_POLICY_PRESET_LABELS: Record<BotPolicyPreset, string> = {
  default: 'Default',
  allow_all_identified: 'Allow all identified bots',
  search_engines_only: 'Search engines only',
  no_ai_training: 'No AI training',
  no_ai: 'No AI',
};

export const BOT_POLICY_PRESET_DESCRIPTIONS: Record<BotPolicyPreset, string> = {
  default:
    'Search engines, previews, AI assistants answering a person and monitors are allowed; SEO tools, AI training, data resellers and scripts are denied.',
  allow_all_identified:
    'Every bot that says who it is is allowed. Unidentified automation and botnets stay denied.',
  search_engines_only: 'Only search engines are allowed.',
  no_ai_training:
    'Every bot that says who it is is allowed, except AI training crawlers and AI data APIs.',
  no_ai: 'The Default policy with every AI category denied.',
};

export type BotOverride = BotVerdict;

export interface BotPolicyOverrides {
  preset?: BotPolicyPreset;
  categories?: Partial<Record<BotCategoryId, BotOverride>>;
  bots?: Record<string, BotOverride>;
}

export type VerdictSource = 'preset' | 'preset_exception' | 'category' | 'bot';

export interface ResolvedVerdict {
  verdict: BotVerdict;
  source: VerdictSource;
  /** Human-readable reason for the admin panel. */
  reason: string;
}

interface PresetRules {
  /** Category verdicts; a missing category uses its default. */
  categories: Partial<Record<BotCategoryId, BotVerdict>>;
  /** Keep the per-bot default exceptions (`defaultVerdict` in the catalog). */
  botExceptions: boolean;
}

function allCategories(
  verdict: BotVerdict,
  except: Partial<Record<BotCategoryId, BotVerdict>> = {},
): Partial<Record<BotCategoryId, BotVerdict>> {
  return Object.fromEntries(
    BOT_CATEGORY_IDS.map((id) => [id, except[id] ?? verdict]),
  );
}

const AI_DENIED = Object.fromEntries(
  BOT_CATEGORIES.filter((c) => c.ai).map((c) => [c.id, 'deny' as const]),
);

const PRESETS: Record<BotPolicyPreset, PresetRules> = {
  default: { categories: {}, botExceptions: true },
  allow_all_identified: {
    categories: allCategories('allow', {
      unidentified: 'deny',
      botnets: 'deny',
    }),
    botExceptions: false,
  },
  search_engines_only: {
    categories: allCategories('deny', { search_engines: 'allow' }),
    botExceptions: true,
  },
  no_ai_training: {
    categories: allCategories('allow', {
      unidentified: 'deny',
      botnets: 'deny',
      ai_training: 'deny',
      ai_data: 'deny',
    }),
    botExceptions: false,
  },
  no_ai: { categories: AI_DENIED, botExceptions: true },
};

export function isBotPolicyPreset(value: unknown): value is BotPolicyPreset {
  return (
    typeof value === 'string' &&
    (BOT_POLICY_PRESETS as readonly string[]).includes(value)
  );
}

/** An Arcjet label: upper-case letters, digits and underscores. */
function isBotKey(key: string): boolean {
  return /^[A-Z0-9_]{1,64}$/.test(key);
}

function isVerdict(value: unknown): value is BotVerdict {
  return value === 'allow' || value === 'deny';
}

/**
 * The stored value, cleaned: unknown keys and values are dropped, so a bad
 * document degrades to the Default policy instead of failing a request.
 */
export function parseBotPolicy(value: unknown): BotPolicyOverrides {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const raw = value as Record<string, unknown>;
  const out: BotPolicyOverrides = {};
  if (isBotPolicyPreset(raw.preset) && raw.preset !== 'default') {
    out.preset = raw.preset;
  }
  if (raw.categories && typeof raw.categories === 'object') {
    const categories: Partial<Record<BotCategoryId, BotOverride>> = {};
    for (const [key, verdict] of Object.entries(raw.categories)) {
      if (isBotCategoryId(key) && isVerdict(verdict)) categories[key] = verdict;
    }
    if (Object.keys(categories).length) out.categories = categories;
  }
  if (raw.bots && typeof raw.bots === 'object') {
    const bots: Record<string, BotOverride> = {};
    for (const [key, verdict] of Object.entries(raw.bots)) {
      if (isBotKey(key) && isVerdict(verdict)) bots[key] = verdict;
    }
    if (Object.keys(bots).length) out.bots = bots;
  }
  return out;
}

/** Problems with a value an editor is about to save; empty when valid. */
export function validateBotPolicy(value: unknown): string[] {
  if (value === null || value === undefined) return [];
  if (typeof value !== 'object' || Array.isArray(value)) {
    return ['The bot policy must be an object.'];
  }
  const raw = value as Record<string, unknown>;
  const errors: string[] = [];
  for (const key of Object.keys(raw)) {
    if (!['preset', 'categories', 'bots'].includes(key)) {
      errors.push(`Unknown setting "${key}".`);
    }
  }
  if (raw.preset !== undefined && !isBotPolicyPreset(raw.preset)) {
    errors.push(`Unknown preset "${String(raw.preset)}".`);
  }
  for (const [group, isKey] of [
    ['categories', isBotCategoryId],
    ['bots', isBotKey],
  ] as const) {
    const map = raw[group];
    if (map === undefined) continue;
    if (!map || typeof map !== 'object' || Array.isArray(map)) {
      errors.push(`"${group}" must be an object.`);
      continue;
    }
    for (const [key, verdict] of Object.entries(map)) {
      if (!isKey(key)) errors.push(`Unknown ${group} key "${key}".`);
      if (!isVerdict(verdict)) {
        errors.push(`"${key}" must be "allow" or "deny".`);
      }
    }
  }
  return errors;
}

/** The category's verdict before tenant overrides, and where it came from. */
export function presetCategoryVerdict(
  preset: BotPolicyPreset,
  category: BotCategoryId,
): BotVerdict {
  return (
    PRESETS[preset].categories[category] ?? botCategory(category).defaultVerdict
  );
}

export function categoryVerdict(
  policy: BotPolicyOverrides,
  category: BotCategoryId,
): ResolvedVerdict {
  const preset = policy.preset ?? 'default';
  const override = policy.categories?.[category];
  if (override) {
    return {
      verdict: override,
      source: 'category',
      reason: `Category set to ${override} for this site`,
    };
  }
  const verdict = presetCategoryVerdict(preset, category);
  return {
    verdict,
    source: 'preset',
    reason: `${BOT_POLICY_PRESET_LABELS[preset]} preset: ${botCategory(category).label} ${verdict === 'allow' ? 'allowed' : 'denied'}`,
  };
}

/** One bot's effective verdict for a tenant. */
export function resolveBotVerdict(
  policy: BotPolicyOverrides,
  bot: string | BotEntry,
): ResolvedVerdict {
  const entry = typeof bot === 'string' ? botEntry(bot) : bot;
  const override = policy.bots?.[entry.id];
  if (override) {
    return {
      verdict: override,
      source: 'bot',
      reason: `Set to ${override} for this site`,
    };
  }
  const category = categoryVerdict(policy, entry.category);
  if (category.source === 'category') return category;

  const preset = policy.preset ?? 'default';
  const keepsException =
    PRESETS[preset].botExceptions ||
    ALWAYS_DEFAULT_EXCEPTIONS.includes(entry.id);
  if (
    keepsException &&
    entry.defaultVerdict &&
    entry.defaultVerdict !== category.verdict
  ) {
    return {
      verdict: entry.defaultVerdict,
      source: 'preset_exception',
      reason: `${BOT_POLICY_PRESET_LABELS[preset]} preset: exception to ${botCategory(entry.category).label}${entry.note ? ` (${entry.note})` : ''}`,
    };
  }
  return category;
}

/**
 * A verdict function for one policy, memoised per label. Build it once per
 * policy and reuse it across requests (`botVerdictFor`).
 */
export function createBotVerdict(
  policy: BotPolicyOverrides,
): (bot: string) => BotVerdict {
  const cache = new Map<string, BotVerdict>();
  return (bot) => {
    let verdict = cache.get(bot);
    if (!verdict) {
      verdict = resolveBotVerdict(policy, bot).verdict;
      cache.set(bot, verdict);
    }
    return verdict;
  };
}

const VERDICT_FUNCTIONS = new Map<string, (bot: string) => BotVerdict>();
const VERDICT_FUNCTIONS_MAX = 500;

/** The Default policy's verdicts. */
export const DEFAULT_BOT_VERDICT = createBotVerdict({});
VERDICT_FUNCTIONS.set('{}', DEFAULT_BOT_VERDICT);

/**
 * The verdict function for a stored policy value, shared by every request
 * with the same policy. No stored policy (most tenants) returns the Default
 * at once; otherwise the small stored value is cleaned and serialized to
 * find the shared function (a few microseconds, once per request).
 */
export function botVerdictFor(stored: unknown): (bot: string) => BotVerdict {
  if (stored === null || stored === undefined) return DEFAULT_BOT_VERDICT;
  const policy = parseBotPolicy(stored);
  const key = JSON.stringify(policy);
  let fn = VERDICT_FUNCTIONS.get(key);
  if (!fn) {
    if (VERDICT_FUNCTIONS.size >= VERDICT_FUNCTIONS_MAX) {
      VERDICT_FUNCTIONS.clear();
      VERDICT_FUNCTIONS.set('{}', DEFAULT_BOT_VERDICT);
    }
    fn = createBotVerdict(policy);
    VERDICT_FUNCTIONS.set(key, fn);
  }
  return fn;
}
