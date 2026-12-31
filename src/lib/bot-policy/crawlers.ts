import { OBSERVED_BOTS } from './catalog-data';

/** The crawlers among Arcjet's allowed labels: a browser signal is not one. */
export const crawlersOf = (allowedBots: readonly string[] = []): string[] =>
  allowedBots.filter((bot) => !OBSERVED_BOTS.includes(bot));
