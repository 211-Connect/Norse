import {
  applyWriterRules,
  searchIntent,
  type SearchEnvelope,
  type SearchIntent,
} from '@/app/(app)/features/search/intent';
import { CODE_PATTERN } from '@/app/(app)/shared/lib/search-utils';
import { parseCommaSeparatedValues } from '@/app/(app)/shared/utils/parseCommaSeparatedValues';
import { type SearchEngine } from '@/types/appConfig';

export function taxonomyCanonicalSearch(
  intent: SearchIntent,
  envelope: SearchEnvelope,
  searchEngine: SearchEngine,
) {
  const queryType = intent.queryType.stated ? intent.queryType.value : null;
  const query = intent.query.stated ? intent.query.value.trim() : '';
  const taxonomy = intent.taxonomy.stated ? intent.taxonomy.value : [];
  const codes = taxonomy.length
    ? taxonomy
    : (parseCommaSeparatedValues(query) ?? []);
  const inRegion = intent.region.stated && intent.location.stated;

  const narrowedBeyondCodes =
    (queryType !== null && queryType !== 'taxonomy') ||
    (queryType === null && !taxonomy.length) ||
    (taxonomy.length > 0 && query !== '') ||
    (intent.organizationId.stated && intent.organizationId.value !== '') ||
    (envelope.page !== undefined && envelope.page !== '1') ||
    (!inRegion && (intent.location.stated || intent.coords.stated));
  if (
    narrowedBeyondCodes ||
    !codes.length ||
    !codes.every((code) => CODE_PATTERN.test(code))
  ) {
    return null;
  }

  const written = applyWriterRules(
    searchIntent({
      queryType: 'taxonomy',
      taxonomy: [...new Set(codes)].sort(),
      location: inRegion ? intent.location.value : null,
      region: inRegion ? intent.region.value : null,
    }),
    { passThrough: [] },
    { searchEngine },
  );
  return inRegion && !written.intent.region.stated ? null : written;
}
