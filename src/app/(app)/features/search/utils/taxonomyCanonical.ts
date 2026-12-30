import {
  applyWriterRules,
  searchIntent,
  type SearchEnvelope,
  type SearchIntent,
} from '@/app/(app)/features/search/intent';
import { CODE_PATTERN } from '@/app/(app)/shared/lib/search-utils';
import { parseCommaSeparatedValues } from '@/app/(app)/shared/utils/parseCommaSeparatedValues';
import { type SearchEngine } from '@/types/appConfig';

/**
 * The codes, sorted, when the URL is a search for taxonomy codes and nothing
 * else; null otherwise. v1 searches the codes in `query` only: with the
 * `taxonomy` parameter it finds nothing.
 */
export function taxonomySearchCodes(
  intent: SearchIntent,
  { v2 }: { v2: boolean },
): string[] | null {
  const queryType = intent.queryType.stated ? intent.queryType.value : null;
  const query = intent.query.stated ? intent.query.value.trim() : '';
  const taxonomy = intent.taxonomy.stated ? intent.taxonomy.value : [];
  if (
    (queryType !== null && queryType !== 'taxonomy') ||
    (queryType === null && !taxonomy.length) ||
    (taxonomy.length > 0 && (query !== '' || !v2))
  ) {
    return null;
  }
  const codes = taxonomy.length
    ? taxonomy
    : (parseCommaSeparatedValues(query) ?? []);
  return codes.length && codes.every((code) => CODE_PATTERN.test(code))
    ? [...new Set(codes)].sort()
    : null;
}

/**
 * The search a taxonomy URL's canonical names: its codes and region, without
 * the label, refinements or tracking parameters. Null when the URL is no
 * plain taxonomy search.
 *
 * @param place The region's own name. v1 writes it instead of the URL's
 *   `location`, which can say anything, and has no canonical without it.
 */
export function taxonomyCanonicalSearch(
  intent: SearchIntent,
  envelope: SearchEnvelope,
  searchEngine: SearchEngine,
  { v2, place }: { v2: boolean; place?: string | null },
) {
  const codes = taxonomySearchCodes(intent, { v2 });
  const inRegion = intent.region.stated && intent.location.stated;
  if (
    !codes ||
    (intent.organizationId.stated && intent.organizationId.value !== '') ||
    (envelope.page !== undefined && envelope.page !== '1') ||
    (!inRegion && (intent.location.stated || intent.coords.stated)) ||
    (!v2 && intent.region.stated && !(inRegion && place))
  ) {
    return null;
  }

  const written = applyWriterRules(
    searchIntent({
      queryType: 'taxonomy',
      ...(v2 ? { taxonomy: codes } : { query: codes.join(',') }),
      location: inRegion ? (v2 ? intent.location.value : place) : null,
      region: inRegion ? intent.region.value : null,
    }),
    { passThrough: [] },
    { searchEngine },
  );
  return inRegion && !written.intent.region.stated ? null : written;
}
