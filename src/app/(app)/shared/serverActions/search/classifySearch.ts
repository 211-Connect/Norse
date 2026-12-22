'use server';

import { guardAction } from '@/lib/public-endpoint';
import { isValidLocale } from '@/payload/i18n/locales';

import {
  type AiPredictResponse,
  type AiReRankResponse,
  type NeedWeights,
  predictSearchNeeds,
  reRankSearchNeeds,
} from '../../services/ai-classification-search-service';

const MAX_QUERY_LENGTH = 500;
const MAX_NEED_WEIGHTS = 200;
const MAX_NEED_CODE_LENGTH = 100;

/**
 * Search classification for the search dialog: public endpoints in front of
 * the ML service, never cached, so they have the strictest limit
 * (docs/public-endpoint-protection.md). Both return null when refused, as
 * when classifying fails: the search then runs as typed.
 */
const guardAi = (locale: string, clientTenantId: string) =>
  guardAction({
    endpoint: 'ai',
    access: 'any-public-page',
    clientTenantId,
    limit: 'ai',
    arcjet: { route: 'ai', path: `/${locale}/search` },
  });

export async function classifySearch(
  query: string,
  locale: string,
  clientTenantId: string,
): Promise<AiPredictResponse | null> {
  if (typeof query !== 'string' || query.length > MAX_QUERY_LENGTH) return null;
  if (!query.trim() || !isValidLocale(locale)) return null;

  const guard = await guardAi(locale, clientTenantId);
  return guard.ok
    ? predictSearchNeeds({ query }, locale, guard.tenantId)
    : null;
}

export async function reRankSearch(
  needWeights: NeedWeights,
  locale: string,
  clientTenantId: string,
): Promise<AiReRankResponse | null> {
  if (!needWeights || typeof needWeights !== 'object') return null;
  const weights = Object.entries(needWeights);
  if (
    weights.length > MAX_NEED_WEIGHTS ||
    !weights.every(
      ([code, weight]) =>
        code.length <= MAX_NEED_CODE_LENGTH && Number.isFinite(weight),
    ) ||
    !isValidLocale(locale)
  ) {
    return null;
  }

  const guard = await guardAi(locale, clientTenantId);
  return guard.ok
    ? reRankSearchNeeds(
        { need_weights: Object.fromEntries(weights) },
        locale,
        guard.tenantId,
      )
    : null;
}
