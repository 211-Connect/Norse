import type { MetadataRoute } from 'next';

import { botVerdictFor, indexableRobotsRulesFor } from '@/lib/bot-policy';

/**
 * robots.txt for a host search engines may index, from the tenant's bot
 * policy (`tenants.seo.botPolicy`, docs/bot-policy.md): every denied bot
 * that reads robots.txt is told to stay away, so it never costs an Arcjet
 * decision. Arcjet enforces the same verdicts for the ones that ignore it.
 * No stored policy: the Default policy.
 */
export function indexableRobotsRules(
  storedBotPolicy?: unknown,
): MetadataRoute.Robots {
  return { rules: indexableRobotsRulesFor(botVerdictFor(storedBotPolicy)) };
}
