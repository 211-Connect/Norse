import type { BotCategoryId, BotVerdict } from './categories';

/**
 * Hand-kept facts per bot (docs/bot-policy.md). Everything not listed here
 * comes from Arcjet's `well-known-bots` list and is placed by
 * `ARCJET_CATEGORY_SEED`.
 *
 * - `category`: our category, when Arcjet's seed is wrong or missing.
 * - `robots`: the user-agent tokens the bot reads in robots.txt. Only these
 *   bots get a `Disallow: /` group when denied; the rest are Arcjet-only.
 * - `userAgents`: the User-Agent substrings that name the bot for the load
 *   limits, in place of the robots tokens (the default) when those are not
 *   in the header or would also match people's browsers.
 * - `defaultVerdict`: an exception to the category's default, applied by
 *   the presets that keep the default exceptions.
 * - `robotsOnly`: a robots.txt token with no Arcjet label (e.g.
 *   Google-Extended): never seen by Arcjet, only written to robots.txt.
 * - `notInSdk`: a label Arcjet returns that the installed SDK's list does not
 *   have yet.
 */
export interface BotFacts {
  category?: BotCategoryId;
  robots?: readonly string[];
  userAgents?: readonly string[];
  defaultVerdict?: BotVerdict;
  robotsOnly?: boolean;
  notInSdk?: boolean;
  /** Shown in the admin tree. */
  note?: string;
}

/**
 * Arcjet category → ours, first match wins. Operator categories (GOOGLE,
 * META, …) are tags only. `CATEGORY:ADVERTISING` is not seeded to `ads`:
 * besides the ad platforms' own landing-page checks it holds third-party ad
 * and SEO bots, so only the platforms are named below.
 */
export const ARCJET_CATEGORY_SEED: readonly [string, BotCategoryId][] = [
  ['CATEGORY:BOTNET', 'botnets'],
  ['CATEGORY:AI', 'ai_training'],
  ['CATEGORY:PROGRAMMATIC', 'http_tools'],
  ['CATEGORY:TOOL', 'http_tools'],
  ['CATEGORY:SEARCH_ENGINE', 'search_engines'],
  ['CATEGORY:PREVIEW', 'previews'],
  ['CATEGORY:SOCIAL', 'social'],
  ['CATEGORY:FEEDFETCHER', 'feeds'],
  ['CATEGORY:MONITOR', 'monitors'],
  ['CATEGORY:OPTIMIZER', 'seo_tools'],
  ['CATEGORY:ARCHIVE', 'archives'],
  ['CATEGORY:ACADEMIC', 'archives'],
];

export const BOT_FACTS: Readonly<Record<string, BotFacts>> = {
  // ── Search engines ────────────────────────────────────────────────────
  GOOGLE_CRAWLER: { category: 'search_engines', robots: ['Googlebot'] },
  GOOGLE_CRAWLER_MOBILE: {
    category: 'search_engines',
    robots: ['Googlebot'],
  },
  GOOGLE_CRAWLER_IMAGE: {
    category: 'search_engines',
    robots: ['Googlebot-Image'],
  },
  GOOGLE_CRAWLER_NEWS: {
    category: 'search_engines',
    robots: ['Googlebot-News'],
  },
  GOOGLE_CRAWLER_VIDEO: {
    category: 'search_engines',
    robots: ['Googlebot-Video'],
  },
  GOOGLE_INSPECTION_TOOL: {
    category: 'search_engines',
    robots: ['Google-InspectionTool'],
    note: 'Search Console URL inspection',
  },
  GOOGLE_CRAWLER_STORE: {
    category: 'search_engines',
    robots: ['Storebot-Google'],
  },
  BING_CRAWLER: { category: 'search_engines', robots: ['bingbot'] },
  MSN_CRAWLER: { category: 'search_engines', robots: ['msnbot'] },
  APPLE_CRAWLER: { category: 'search_engines', robots: ['Applebot'] },
  DUCKDUCKGO_CRAWLER: { category: 'search_engines', robots: ['DuckDuckBot'] },
  YAHOO_CRAWLER: { category: 'search_engines', robots: ['Slurp'] },
  YANDEX_CRAWLER: { category: 'search_engines', robots: ['YandexBot'] },
  QWANT_CRAWLER: { category: 'search_engines', robots: ['Qwantbot'] },
  NAVER_CRAWLER: { category: 'search_engines', robots: ['Yeti'] },
  BAIDU_CRAWLER: { category: 'search_engines', robots: ['Baiduspider'] },
  SEZNAM_CRAWLER: { category: 'search_engines', robots: ['SeznamBot'] },
  MOJEEK_CRAWLER: { category: 'search_engines', robots: ['MojeekBot'] },
  KAGI_CRAWLER: { category: 'search_engines', robots: ['Kagibot'] },
  COCCOC_CRAWLER: { category: 'search_engines', robots: ['coccocbot'] },
  // `Daum` alone also matches the Daum app's in-app browser (`DaumApps`).
  DAUM_CRAWLER: {
    category: 'search_engines',
    robots: ['Daum'],
    userAgents: ['Daumoa'],
  },
  IBOU_BOT: { category: 'search_engines' },
  IBOU_SEARCH: { category: 'search_engines', notInSdk: true },
  ISONSEARCH_CRAWLER: { category: 'search_engines', notInSdk: true },
  YISOU_CRAWLER: {
    category: 'search_engines',
    robots: ['YisouSpider'],
    defaultVerdict: 'deny',
    note: 'Shenma (China); brings no visitors to a US directory',
  },
  SOGOU_CRAWLER: {
    category: 'search_engines',
    robots: ['Sogou web spider'],
    // Not `Sogou` alone: that also matches the Sogou browser.
    userAgents: ['Sogou web spider', 'Sogou inst spider', 'Sogou Pic Spider'],
    defaultVerdict: 'deny',
    note: 'Sogou (China); brings no visitors to a US directory',
  },
  PETALSEARCH_CRAWLER: {
    category: 'search_engines',
    robots: ['PetalBot'],
    defaultVerdict: 'deny',
    note: 'Huawei Petal Search; brings no visitors to a US directory',
  },

  // ── AI search indexing ────────────────────────────────────────────────
  OPENAI_CRAWLER_SEARCH: { category: 'ai_search', robots: ['OAI-SearchBot'] },
  ANTHROPIC_CRAWLER_SEARCH: {
    category: 'ai_search',
    robots: ['Claude-SearchBot'],
  },
  PERPLEXITY_CRAWLER: { category: 'ai_search', robots: ['PerplexityBot'] },
  DUCKASSIST_BOT: { category: 'ai_search', robots: ['DuckAssistBot'] },
  AZURE_AI_SEARCHBOT: { category: 'ai_search', robots: ['AzureAI-SearchBot'] },
  AMAZON_SEARCHBOT: { category: 'ai_search', robots: ['Amzn-SearchBot'] },
  META_WEBINDEXER: { category: 'ai_search', robots: ['meta-webindexer'] },
  YOU_CRAWLER: { category: 'ai_search', robots: ['YouBot'] },
  KIMI_SEARCHBOT: { category: 'ai_search' },
  MISTRAL_AI_INDEX: { category: 'ai_search' },
  CLOUDFLARE_AI_SEARCH: { category: 'ai_search' },
  AI_SEARCH_BOT: { category: 'ai_search' },
  PHIND_BOT: { category: 'ai_search' },
  AMAZON_ALEXA_CRAWLER: { category: 'ai_search' },

  // ── AI on a person's request ──────────────────────────────────────────
  OPENAI_CRAWLER_USER: { category: 'ai_user', robots: ['ChatGPT-User'] },
  ANTHROPIC_CRAWLER_USER: { category: 'ai_user', robots: ['Claude-User'] },
  PERPLEXITY_USER: { category: 'ai_user', robots: ['Perplexity-User'] },
  MISTRAL_AI_USER: { category: 'ai_user', robots: ['MistralAI-User'] },
  META_CRAWLER_USER: { category: 'ai_user', robots: ['meta-externalfetcher'] },
  AMAZON_USER: { category: 'ai_user', robots: ['Amzn-User'] },
  KIMI_USER: { category: 'ai_user' },
  KAGI_FETCHER: { category: 'ai_user' },
  GOOGLE_GEMINI_DEEP_RESEARCH: { category: 'ai_user' },
  GOOGLE_GEMINI_NOTEBOOK: {
    category: 'ai_user',
    robots: ['Google-NotebookLM'],
  },
  KEENABLE_USER: { category: 'ai_user', notInSdk: true },
  AMAZON_QUICK: { category: 'ai_user', notInSdk: true },
  MOZILLA_TABSTACK: { category: 'ai_user' },

  // ── AI agents and coding tools ────────────────────────────────────────
  CHATGPT_AGENT: { category: 'ai_agents', notInSdk: true },
  ANTHROPIC_CLAUDE_CODE: { category: 'ai_agents', notInSdk: true },
  ANTHROPIC_CLAUDE_AGENT: { category: 'ai_agents', notInSdk: true },
  GITHUB_COPILOT: { category: 'ai_agents', notInSdk: true },
  OPENCODE: { category: 'ai_agents', notInSdk: true },
  XAI_GROK_AGENT: { category: 'ai_agents', notInSdk: true },
  DEEPSEEK_HARNESS: { category: 'ai_agents', notInSdk: true },
  AMAZON_KIRO: { category: 'ai_agents', notInSdk: true },
  ELEVENLABS_CRAWLER: { category: 'ai_agents', notInSdk: true },
  META_MUSE: { category: 'ai_agents', notInSdk: true },
  CLOUDFLARE_BROWSER_RUN: { category: 'ai_agents', notInSdk: true },
  AMAZON_BEDROCK_AGENTCORE_BROWSER: { category: 'ai_agents' },
  GOOGLE_AGENT: { category: 'ai_agents' },

  // ── AI training ───────────────────────────────────────────────────────
  OPENAI_CRAWLER: { category: 'ai_training', robots: ['GPTBot'] },
  ANTHROPIC_CRAWLER: { category: 'ai_training', robots: ['ClaudeBot'] },
  ANTHROPIC_AI: { category: 'ai_training', robots: ['anthropic-ai'] },
  AMAZON_CRAWLER: {
    category: 'ai_training',
    robots: ['Amazonbot'],
    note: 'Feeds Alexa answers and model training',
  },
  BYTEDANCE_CRAWLER: { category: 'ai_training', robots: ['Bytespider'] },
  META_CRAWLER: { category: 'ai_training', robots: ['Meta-ExternalAgent'] },
  TIKTOK_CRAWLER: { category: 'ai_training', robots: ['TikTokSpider'] },
  COHERE_CRAWLER: {
    category: 'ai_training',
    robots: ['cohere-training-data-crawler'],
  },
  MISTRAL_AI_TRAINING: { category: 'ai_training' },
  AI2_CRAWLER: { category: 'ai_training', robots: ['AI2Bot'] },
  AI2_CRAWLER_DOLMA: { category: 'ai_training', robots: ['Ai2Bot-Dolma'] },
  KIMI_BOT: { category: 'ai_training' },
  TIMPI_CRAWLER: { category: 'ai_training', robots: ['Timpibot'] },
  IMAGESIFT_CRAWLER: { category: 'ai_training', robots: ['ImagesiftBot'] },
  VELEN_CRAWLER: { category: 'ai_training', robots: ['VelenPublicWebCrawler'] },
  GOOGLE_EXTENDED: {
    category: 'ai_training',
    robots: ['Google-Extended'],
    robotsOnly: true,
    note: 'robots.txt only: Gemini training opt-out; Google Search is not affected',
  },
  APPLE_EXTENDED: {
    category: 'ai_training',
    robots: ['Applebot-Extended'],
    robotsOnly: true,
    note: 'robots.txt only: Apple AI training opt-out; Apple search is not affected',
  },

  // ── AI data APIs ──────────────────────────────────────────────────────
  EXA_SEARCHBOT: { category: 'ai_data', robots: ['ExaBot'] },
  EXA_USER: { category: 'ai_data', notInSdk: true },
  LINKUP_BOT: { category: 'ai_data', robots: ['LinkupBot'] },
  SHAPBOT: { category: 'ai_data', robots: ['ShapBot'] },
  SHAP_USER: { category: 'ai_data', notInSdk: true },
  TAVILY_BOT: { category: 'ai_data' },
  FIRECRAWL_AGENT: { category: 'ai_data', robots: ['FirecrawlAgent'] },
  CRAWL4AI: { category: 'ai_data' },
  APIFY_BOT: { category: 'ai_data' },
  DIFFBOT_CRAWLER: { category: 'ai_data', robots: ['Diffbot'] },
  BRIGHTBOT: { category: 'ai_data' },
  WEBZIO_CRAWLER: { category: 'ai_data', robots: ['webzio-extended'] },
  WEBZIO_CRAWLER_AI: { category: 'ai_data' },
  OMGILI_CRAWLER: { category: 'ai_data', robots: ['omgili'] },
  CHANNEL3_BOT: { category: 'ai_data' },
  FLYRIVER_BOT: { category: 'ai_data' },
  RIVER_CRAWLER: { category: 'ai_data', notInSdk: true },
  REFLECTIONBOT: { category: 'ai_data', notInSdk: true },
  GOOGLE_CRAWLER_CLOUDVERTEX: {
    category: 'ai_data',
    robots: ['Google-CloudVertexBot'],
  },
  AMAZON_KENDRA: { category: 'ai_data', notInSdk: true },

  // ── Previews and social ───────────────────────────────────────────────
  FACEBOOK_CRAWLER: {
    category: 'social',
    note: 'Largest bot by volume, but steady (no bursts)',
  },
  FACEBOOK_SHARE_CRAWLER: { category: 'previews' },
  META_EXTERNALHIT: {
    category: 'previews',
    robots: ['facebookexternalhit'],
  },
  LINKEDIN_CRAWLER: { category: 'previews', robots: ['LinkedInBot'] },
  TWITTER_CRAWLER: { category: 'previews', robots: ['Twitterbot'] },
  SLACK_CRAWLER: { category: 'previews', robots: ['Slackbot'] },
  DISCORD_CRAWLER: { category: 'previews', robots: ['Discordbot'] },
  TELEGRAM_CRAWLER: { category: 'previews', robots: ['TelegramBot'] },
  // The link-preview fetcher sends `WhatsApp/2.x`; people browsing from the
  // app don't.
  WHATSAPP_CRAWLER: { category: 'previews', userAgents: ['WhatsApp/'] },
  PINTEREST_CRAWLER: { category: 'previews', robots: ['Pinterestbot'] },
  PINTREST_CRAWLER: { category: 'previews' },

  // ── Accessibility ─────────────────────────────────────────────────────
  GOOGLE_READ_ALOUD: {
    category: 'accessibility',
    userAgents: ['Google-Read-Aloud'],
  },

  // ── Monitors and site audits ──────────────────────────────────────────
  SITEIMPROVE_CRAWLER: {
    category: 'monitors',
    note: 'State of Minnesota accessibility scanner (MBOA)',
  },
  HUBSPOT_CRAWLER: { category: 'monitors' },
  MONSIDO_CRAWLER: { category: 'monitors' },
  GOOGLE_LIGHTHOUSE: { category: 'monitors', note: 'PageSpeed Insights' },
  GOOGLE_CRAWLER_SAFETY: { category: 'monitors', note: 'Safe Browsing checks' },
  GOOGLE_STRUCTURED_DATA_TESTING_TOOL: { category: 'monitors' },
  GOOGLE_SITE_VERIFICATION: { category: 'monitors' },

  // ── Ads verification ──────────────────────────────────────────────────
  GOOGLE_ADSBOT: {
    category: 'ads',
    robots: ['AdsBot-Google'],
    note: 'Ignores `User-agent: *`; denying it gets ads disapproved',
  },
  GOOGLE_ADSBOT_MOBILE: { category: 'ads', robots: ['AdsBot-Google-Mobile'] },
  GOOGLE_ADWORDS: { category: 'ads' },
  GOOGLE_ADS_CONVERSIONS: { category: 'ads' },
  GOOGLE_ADSENSE: { category: 'ads', robots: ['Mediapartners-Google'] },
  GOOGLE_ADSENSE_GOOGLEBOT: { category: 'ads' },
  BING_ADS: { category: 'ads', robots: ['adidxbot'] },
  META_EXTERNALADS: { category: 'ads' },
  SNAPCHAT_ADSBOT: { category: 'ads' },
  AMAZON_ADBOT: { category: 'ads' },

  // ── SEO tools ─────────────────────────────────────────────────────────
  SEMRUSH_CRAWLER: { category: 'seo_tools', robots: ['SemrushBot'] },
  SEMRUSH_SITE_AUDIT: {
    category: 'seo_tools',
    robots: ['SiteAuditBot'],
    notInSdk: true,
  },
  AHREFS_CRAWLER: { category: 'seo_tools', robots: ['AhrefsBot'] },
  AHREFS_SITE_AUDIT: { category: 'seo_tools', robots: ['AhrefsSiteAudit'] },
  MAJESTIC_CRAWLER: { category: 'seo_tools', robots: ['MJ12bot'] },
  MOZ_CRAWLER: { category: 'seo_tools', robots: ['DotBot'] },
  MOZ_SITE_AUDIT: { category: 'seo_tools', robots: ['rogerbot'] },
  DATAFORSEO_CRAWLER: { category: 'seo_tools', robots: ['DataForSeoBot'] },
  SERPSTATBOT_CRAWLER: { category: 'seo_tools', robots: ['serpstatbot'] },
  SE_RANKING_CRAWLER: { category: 'seo_tools', notInSdk: true },
  BRIGHTEDGE_CRAWLER: { category: 'seo_tools', robots: ['BrightEdge Crawler'] },
  SCREAMINGFROG_CRAWLER: { category: 'seo_tools' },
  SEOZOOM_CRAWLER: { category: 'seo_tools' },
  SEOPROFILER_CRAWLER: { category: 'seo_tools' },
  SEARCHATLAS_CRAWLER: { category: 'seo_tools' },
  SISTRIX_CRAWLER: { category: 'seo_tools' },
  BOTIFY_CRAWLER: { category: 'seo_tools' },
  AWARIO_CRAWLER: { category: 'seo_tools', robots: ['AwarioBot'] },
  AWARIO_CRAWLER_SMART: { category: 'seo_tools' },
  DATAPROVIDER_CRAWLER: { category: 'seo_tools' },

  // ── Archives and research ─────────────────────────────────────────────
  CCBOT_CRAWLER: { category: 'archives', robots: ['CCBot'] },
  COMMONCRAWL_CRAWLER: { category: 'archives' },
  TURNITIN_CRAWLER: { category: 'archives', robots: ['TurnitinBot'] },
  IA_ARCHIVER: { category: 'archives', robots: ['ia_archiver'] },
  ARCHIVEORG_ARCHIVER: { category: 'archives', robots: ['archive.org_bot'] },
  INTERNETARCHIVE_CRAWLER_OSS: { category: 'archives' },
  SEMANTICSCHOLAR_CRAWLER: { category: 'archives' },
  CLUEWEB_CRAWLER: { category: 'archives', notInSdk: true },
  GOOGLE_CRAWLER_OTHER: {
    category: 'archives',
    robots: ['GoogleOther'],
    note: "Google's research and one-off crawls; not Search",
  },

  // ── HTTP libraries and tools ──────────────────────────────────────────
  HEADLESS_CHROME: { category: 'http_tools' },
  JAVASCRIPT_BUN: { category: 'http_tools', notInSdk: true },
  JAVASCRIPT_UNDICI: { category: 'http_tools', notInSdk: true },
  JAVASCRIPT_NODEJS_FETCH: { category: 'http_tools', notInSdk: true },
  JAVASCRIPT_DENO: { category: 'http_tools', notInSdk: true },
  LYCHEE: { category: 'http_tools', notInSdk: true },
  POWERSHELL: { category: 'http_tools', notInSdk: true },
  RUBY_NET_HTTP: { category: 'http_tools', notInSdk: true },
  PHP_GUZZLE: { category: 'http_tools', notInSdk: true },
  DART_HTTP: { category: 'http_tools', notInSdk: true },
  JAVA_URLCONNECTION: { category: 'http_tools', notInSdk: true },

  // ── Unidentified automation ───────────────────────────────────────────
  UNKNOWN_BOT: {
    category: 'unidentified',
    note: 'Automation Arcjet could not name. Allowing it lets through most scrapers.',
  },
  ARCJET_SIGNALS: {
    category: 'unidentified',
    defaultVerdict: 'allow',
    note: 'Arcjet browser signals: observed, not enforced yet',
  },
};

/**
 * Bots allowed in every preset unless a tenant overrides them: not a bot
 * policy choice, but a signal still being observed.
 */
export const ALWAYS_DEFAULT_EXCEPTIONS: readonly string[] = ['ARCJET_SIGNALS'];
