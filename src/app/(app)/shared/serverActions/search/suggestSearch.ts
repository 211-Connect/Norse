'use server';

import type { SuggestionCombinedResponseDto } from '@/lib/api/generated/data-contracts';
import { consumeEndpointLimit, guardAction } from '@/lib/public-endpoint';
import { withUncachedLimit } from '@/lib/public-endpoint/uncached';
import { isValidLocale } from '@/payload/i18n/locales';

import { getSearchSuggestions } from '../../services/search-suggestions-service';

const MAX_TERM_LENGTH = 500;

/**
 * Autocomplete for the search box. A public endpoint
 * (docs/public-endpoint-protection.md). Not sent to Arcjet: it runs as a
 * person types, so it would use up their per-IP limit. Empty when refused.
 */
export async function suggestSearch(
  term: string,
  locale: string,
  clientTenantId: string,
): Promise<SuggestionCombinedResponseDto> {
  const none = { taxonomies: [], organizations: [] };
  if (typeof term !== 'string' || term.length > MAX_TERM_LENGTH) return none;
  if (!term.trim() || !isValidLocale(locale)) return none;

  const guard = await guardAction({
    access: 'any-public-page',
    clientTenantId,
  });
  if (!guard.ok) return none;
  const { tenantId } = guard;

  return withUncachedLimit(
    () => consumeEndpointLimit('suggestions', tenantId),
    (beforeFetch) =>
      getSearchSuggestions(term, { locale, tenantId }, beforeFetch),
    none,
  );
}
