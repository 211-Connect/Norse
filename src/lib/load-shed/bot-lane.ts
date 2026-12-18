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
]);

/** The lane of a bot named by `botOfUserAgent`. */
export function botLaneOf(bot: string): BotLane {
  return SEARCH_ENGINE_LANE.has(bot) ? 'search_engine' : 'bot';
}
