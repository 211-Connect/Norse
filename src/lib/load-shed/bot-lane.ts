import { BOT_FACTS } from '@/lib/bot-policy/catalog-data';

import type { BotLane } from './config';

/**
 * Google and Bing's search crawlers (Arcjet labels). Other search engines
 * use the shared bot lane.
 */
const SEARCH_ENGINE_LANE: ReadonlySet<string> = new Set([
  'GOOGLE_CRAWLER',
  'GOOGLE_CRAWLER_IMAGE',
  'GOOGLE_CRAWLER_MOBILE',
  'GOOGLE_CRAWLER_NEWS',
  'GOOGLE_CRAWLER_VIDEO',
  'GOOGLE_INSPECTION_TOOL',
  'BING_CRAWLER',
  // Facebook's other name for its link-preview fetcher.
  'FACEBOOK_CRAWLER',
]);

/**
 * The lane of a bot named by `botOfUserAgent`. Link previews share the
 * gentler one: somebody is sharing the page, and Facebook's fetcher alone
 * averages 120 requests a minute (December 2026), twice the other bots' limit.
 */
export function botLaneOf(bot: string): BotLane {
  return SEARCH_ENGINE_LANE.has(bot) || BOT_FACTS[bot]?.category === 'previews'
    ? 'search_engine'
    : 'bot';
}
