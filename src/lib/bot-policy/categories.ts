/**
 * Our bot categories (docs/bot-policy.md). Each bot in the catalog sits in
 * exactly one. Arcjet's own categories overlap and file hundreds of named
 * bots under `CATEGORY:UNKNOWN`, so they only seed this list; they stay
 * visible as tags.
 *
 * Pure data: imported by pages, the proxy and the Payload admin bundle.
 */

export type BotVerdict = 'allow' | 'deny';

export const BOT_CATEGORY_IDS = [
  'search_engines',
  'ai_search',
  'ai_user',
  'ai_agents',
  'ai_training',
  'ai_data',
  'previews',
  'social',
  'feeds',
  'accessibility',
  'monitors',
  'ads',
  'seo_tools',
  'archives',
  'http_tools',
  'other',
  'botnets',
  'unidentified',
] as const;

export type BotCategoryId = (typeof BOT_CATEGORY_IDS)[number];

export interface BotCategory {
  id: BotCategoryId;
  label: string;
  description: string;
  /** Verdict in the Default preset. */
  defaultVerdict: BotVerdict;
  /** An AI category: denied by the "No AI" preset. */
  ai: boolean;
}

export const BOT_CATEGORIES: readonly BotCategory[] = [
  {
    id: 'search_engines',
    label: 'Search engines',
    description: 'Crawlers that list the site in web search results.',
    defaultVerdict: 'allow',
    ai: false,
  },
  {
    id: 'ai_search',
    label: 'AI search indexing',
    description:
      'Crawlers that index pages ahead of time so AI assistants can answer questions with them.',
    defaultVerdict: 'allow',
    ai: true,
  },
  {
    id: 'ai_user',
    label: "AI on a person's request",
    description:
      'An AI assistant fetching a page because a person asked it a question.',
    defaultVerdict: 'allow',
    ai: true,
  },
  {
    id: 'ai_agents',
    label: 'AI agents and coding tools',
    description:
      'Autonomous agents and coding assistants browsing or scraping on their own.',
    defaultVerdict: 'deny',
    ai: true,
  },
  {
    id: 'ai_training',
    label: 'AI training',
    description: 'Crawlers that collect pages to train AI models.',
    defaultVerdict: 'deny',
    ai: true,
  },
  {
    id: 'ai_data',
    label: 'AI data APIs',
    description:
      'Companies that crawl and resell web content to AI products through an API.',
    defaultVerdict: 'deny',
    ai: true,
  },
  {
    id: 'previews',
    label: 'Previews and messaging',
    description:
      'Link previews in chat apps, email and social posts when someone shares a link.',
    defaultVerdict: 'allow',
    ai: false,
  },
  {
    id: 'social',
    label: 'Social networks',
    description: 'Social networks reading shared pages.',
    defaultVerdict: 'allow',
    ai: false,
  },
  {
    id: 'feeds',
    label: 'Feed readers',
    description: 'RSS and news readers.',
    defaultVerdict: 'allow',
    ai: false,
  },
  {
    id: 'accessibility',
    label: 'Accessibility',
    description: 'Tools that read pages aloud or adapt them for a person.',
    defaultVerdict: 'allow',
    ai: false,
  },
  {
    id: 'monitors',
    label: 'Monitors and site audits',
    description:
      'Uptime monitors, validators and accessibility or quality scanners.',
    defaultVerdict: 'allow',
    ai: false,
  },
  {
    id: 'ads',
    label: 'Ads verification',
    description:
      'Ad platforms checking the landing pages of ads (e.g. Google AdsBot).',
    defaultVerdict: 'allow',
    ai: false,
  },
  {
    id: 'seo_tools',
    label: 'SEO tools',
    description: 'SEO and marketing crawlers building backlink and rank data.',
    defaultVerdict: 'deny',
    ai: false,
  },
  {
    id: 'archives',
    label: 'Archives and research',
    description: 'Web archives, datasets and academic crawlers.',
    defaultVerdict: 'deny',
    ai: false,
  },
  {
    id: 'http_tools',
    label: 'HTTP libraries and tools',
    description:
      'Scripts and command-line tools (curl, Python, headless browsers).',
    defaultVerdict: 'deny',
    ai: false,
  },
  {
    id: 'other',
    label: 'Other identified bots',
    description: 'Named bots with no better category.',
    defaultVerdict: 'deny',
    ai: false,
  },
  {
    id: 'botnets',
    label: 'Botnets',
    description: 'Malware and botnet traffic.',
    defaultVerdict: 'deny',
    ai: false,
  },
  {
    id: 'unidentified',
    label: 'Unidentified automation',
    description:
      'Automated clients that do not say who they are, and Arcjet browser signals.',
    defaultVerdict: 'deny',
    ai: false,
  },
];

const BY_ID = new Map(BOT_CATEGORIES.map((c) => [c.id, c]));

export function botCategory(id: BotCategoryId): BotCategory {
  return BY_ID.get(id) ?? BY_ID.get('other')!;
}

export function isBotCategoryId(value: unknown): value is BotCategoryId {
  return typeof value === 'string' && BY_ID.has(value as BotCategoryId);
}
