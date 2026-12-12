import type {
  AiClassificationScenario,
  AiPredictOption,
} from '@/app/(app)/shared/services/ai-classification-search-service';
import type { FindResourcesQuery } from '@/app/(app)/shared/services/search-service';
import {
  isEverywhereLocation,
  isTaxonomySearch,
  QueryType,
} from '@/app/(app)/shared/lib/search-utils';
import { getSortOption } from '@/app/(app)/shared/utils/getSortOption';
import { isRegionId } from '@/types/areaSearch';

import type { Slot } from './slot';
import type { SearchIntent } from './slots';

const valueOf = <T>(slot: Slot<T>): T | undefined =>
  slot.stated ? slot.value : undefined;

/** Empty counts as stated in the intent; the old shape drops it. */
const nonEmpty = (slot: Slot<string>) => valueOf(slot) || undefined;

/**
 * The intent in the shape the search service and the deep-link gate take. This is where the readings that the intent
 * deliberately does not make live: empty is absent, "Everywhere" is no location, a malformed region is no
 * region, age 0 is no age, and
 * sort falls back to distance for a located text or taxonomy search and to relevance otherwise (and to relevance
 * from distance without valid coords).
 */
export function toFindResourcesQuery(
  intent: SearchIntent,
  { v2 = false }: { v2?: boolean } = {},
): FindResourcesQuery {
  const coordinates = valueOf(intent.coords);
  const location = nonEmpty(intent.location);
  const region = nonEmpty(intent.region)?.trim();
  const taxonomy = valueOf(intent.taxonomy);
  const query = nonEmpty(intent.query);
  const queryType = nonEmpty(intent.queryType);
  return {
    query,
    queryLabel: nonEmpty(intent.queryLabel),
    queryType,
    organizationId: nonEmpty(intent.organizationId),
    location: isEverywhereLocation(location) ? undefined : location,
    coordinates,
    region: isRegionId(region) ? region : undefined,
    distance: nonEmpty(intent.distance),
    taxonomy: taxonomy?.length ? taxonomy : undefined,
    filters: valueOf(intent.filters) as FindResourcesQuery['filters'],
    sort: getSortOption(
      valueOf(intent.sort) ?? null,
      coordinates,
      // Text and taxonomy only: an unstated type may be hybrid (the tenant's engine decides it), and hybrid
      // stays relevance (see getSortOption).
      queryType === QueryType.Text || isTaxonomySearch(queryType, query),
      v2,
      query && isRegionId(region) ? region : undefined,
    ),
    age: valueOf(intent.age) || undefined,
    ...(v2 ? v2Slots(intent) : {}),
  };
}

function v2Slots(
  intent: SearchIntent,
): Pick<
  FindResourcesQuery,
  'needs' | 'passedNeeds' | 'notNeeded' | 'unanswered' | 'urgency' | 'other'
> {
  return {
    needs: valueOf(intent.needs)?.length ? valueOf(intent.needs) : undefined,
    passedNeeds: valueOf(intent.passedNeeds)?.length
      ? valueOf(intent.passedNeeds)
      : undefined,
    notNeeded: valueOf(intent.notNeeded)?.length
      ? valueOf(intent.notNeeded)
      : undefined,
    unanswered: valueOf(intent.unanswered)?.length
      ? valueOf(intent.unanswered)
      : undefined,
    urgency: valueOf(intent.urgency),
    other: nonEmpty(intent.other),
  };
}

/** The clarify step a URL carries, as the page and the dialog read it. */
export type LegacyAiClarifyState = {
  autoOpenDialog: boolean;
  scenario?: AiClassificationScenario;
  options: AiPredictOption[];
  selectedCodes: string[];
};

/** The clarify state the URL carries, or null when it carries none. */
export function toLegacyAiClarifyState(
  intent: SearchIntent,
): LegacyAiClarifyState | null {
  const scenario = valueOf(intent.aiScenario);
  const options = valueOf(intent.aiOptions) ?? [];
  if (!scenario && options.length === 0) return null;
  return {
    autoOpenDialog: Boolean(scenario),
    options,
    scenario,
    selectedCodes: options.filter((o) => o.pre_selected).map((o) => o.code),
  };
}
