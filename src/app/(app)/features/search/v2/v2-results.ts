import { formatAddressForDisplay } from '@/app/(app)/shared/lib/utils';
import type { ResultType } from '@/app/(app)/shared/store/results';
import { transformFacetsToArray } from '@/app/(app)/shared/utils/toFacetsWithTranslation';
import { toResultTaxonomies } from '@/app/(app)/shared/utils/toResultTaxonomies';
import { ensureUrlProtocol } from '@/utils';
import { contactNumberOf } from '@/utils/emergency-hotlines';

import {
  leadingCrisisResultIds,
  needCovers,
  totalOf,
  type V2Hit,
  type V2Question,
  type V2Response,
  topNeedOf,
} from './v2-contract';
import { NEED_TIER1_NAMES } from './need-tier1-names';
import { typedTownLine, type TypedTownLine } from './v2-typed-town';

const obj = (value: unknown): Record<string, any> =>
  value && typeof value === 'object' ? (value as Record<string, any>) : {};

export function hitToResult(
  hit: V2Hit,
  facetDefinitions: Record<string, Record<string, string>> = {},
  locale = 'en',
): ResultType {
  const source = obj(hit._source);
  const service = obj(source.service);
  const location = obj(source.location);
  const organization = obj(source.organization);
  const facets = transformFacetsToArray(
    source.facets,
    facetDefinitions,
    locale,
  );
  const result = {
    _id: hit._id,
    id: source.service_at_location_id ?? null,
    serviceId: source.service_id ?? null,
    alert: service.alert ?? null,
    alertStartDate: service.alert_start_date ?? null,
    priority: source.priority,
    serviceName: service.name ?? null,
    attribution: source.attribution ?? null,
    name: source.name ?? null,
    locationName: location.name ?? null,
    organizationAlternateName: organization.alternate_name ?? null,
    summary: service.summary ?? null,
    description: service.description ?? null,
    phone: source.phone ?? null,
    website: ensureUrlProtocol(source.url as string | undefined),
    email: source.email ?? null,
    address: formatAddressForDisplay(location.physical_address) ?? '',
    location: location.point ?? null,
    distanceMiles: hit.distance_miles ?? null,
    virtual: obj(location.physical_address).type === 'virtual' || null,
    taxonomies: toResultTaxonomies(source.taxonomies),
    eligibility: service.eligibility ?? null,
    applicationProcess: service.application_process ?? null,
    hours: source.schedule ?? null,
    attributeValues: source.attribute_values ?? null,

    facets: facets.length > 0 ? facets : null,
  };
  return Object.fromEntries(
    Object.entries(result).filter(([, value]) => value != null),
  ) as unknown as ResultType;
}

const facetDefinitionsOf = (
  data: V2Response | null | undefined,
  locale: string,
) =>
  Object.fromEntries(
    (Array.isArray(data?.facets) ? data.facets : []).map((f) => [
      f.key,
      { [locale]: f.name?.locale, en: f.name?.en },
    ]),
  );

export type CrisisResults = {
  cards: ResultType[];
  alwaysShown: number;
};

export const NO_CRISIS_RESULTS: CrisisResults = { cards: [], alwaysShown: 0 };

const serviceKeyOf = ({ _id, serviceId }: ResultType) => serviceId ?? _id;

export function crisisResultsOf(
  data: V2Response | null | undefined,
  results: readonly ResultType[],
  locale = 'en',
): CrisisResults {
  const pinnedIds = leadingCrisisResultIds(data?.search?.hits?.hits ?? []);
  const alwaysShown = results.filter(({ _id }) => pinnedIds.includes(_id));
  if (!data || alwaysShown.length === 0) return NO_CRISIS_RESULTS;
  const cardOf = new Map(results.map((card) => [serviceKeyOf(card), card]));
  const leading = new Set(alwaysShown.map(serviceKeyOf));
  const facetDefinitions = facetDefinitionsOf(data, locale);
  const extra = (Array.isArray(data.crisis_more) ? data.crisis_more : [])
    .map((hit) => hitToResult(hit, facetDefinitions, locale))
    .filter((card) => !leading.has(serviceKeyOf(card)));
  return {
    cards: [
      ...alwaysShown,
      ...extra.map((card) => cardOf.get(serviceKeyOf(card)) ?? card),
    ],
    alwaysShown: alwaysShown.length,
  };
}

export function crisisFirst(
  results: readonly ResultType[],
  { cards }: CrisisResults,
): ResultType[] {
  const leading = new Set(cards.map(serviceKeyOf));
  return [
    ...cards,
    ...results.filter((result) => !leading.has(serviceKeyOf(result))),
  ];
}

export function groupOtherLocations(
  entries: readonly { hit: V2Hit; result: ResultType }[],
): ResultType[] {
  const leaders = new Map<string, ResultType>();
  const out: ResultType[] = [];
  for (const { hit, result } of entries) {
    const key = hit.group_key;
    const leader = hit.folded && key ? leaders.get(key) : undefined;
    if (leader) {
      leader.followers = [...(leader.followers ?? []), result];
      continue;
    }
    const { followers: _kept, ...card }: ResultType = result;
    if (key && !hit.folded) {
      card.groupKey = key;
      leaders.set(key, card);
    }
    out.push(card);
  }
  return out;
}

export function v2Results(
  data: V2Response | null | undefined,
  v1: readonly ResultType[],
  locale = 'en',
): { results: ResultType[]; totalResults: number } | null {
  const hits = data?.search?.hits?.hits;
  if (!data || !Array.isArray(hits)) return null;
  const v1ById = new Map(v1.map((result) => [result._id, result]));

  const facetDefinitions = facetDefinitionsOf(data, locale);
  return {
    results: groupOtherLocations(
      hits.map((hit) => ({
        hit,
        result:
          v1ById.get(hit._id) ?? hitToResult(hit, facetDefinitions, locale),
      })),
    ),
    totalResults: totalOf(data),
  };
}

export function needLabelsOf(
  data: V2Response | null | undefined,
  answered?: V2Question,
): Map<string, string> {
  const labels = new Map<string, string>(
    Object.entries(data?.need_names ?? {}).filter(
      ([code]) => !NEED_TIER1_NAMES.has(code),
    ),
  );
  const questions = data?.clarification?.questions ?? [];
  for (const question of answered ? [answered, ...questions] : questions) {
    for (const option of question.options ?? []) {
      if (option.parameter !== 'urgency' && option.label) {
        labels.set(option.value, option.label);
      }
    }
  }
  return labels;
}

export function nonCrisisCount(
  results: readonly Pick<ResultType, '_id'>[],
  hits: Parameters<typeof leadingCrisisResultIds>[0],
): number {
  const pins = new Set(leadingCrisisResultIds(hits));
  return results.filter((result) => !pins.has(result._id)).length;
}

export function weakMatchNoteWithHits({
  weakMatch,
  resultCount,
}: {
  weakMatch: boolean;
  resultCount: number;
}): string | undefined {
  return weakMatch && resultCount > 0 ? 'Few good results.' : undefined;
}

export function v2CallFailed({
  active,
  data,
  isError,
  failureCount,
}: {
  active: boolean;
  data: V2Response | null | undefined;
  isError: boolean;
  failureCount: number;
}): boolean {
  if (!active) return false;
  if (v2Results(data, []) !== null) return false;
  return isError || failureCount > 0 || Boolean(data);
}

export function v2ResultsPending({
  active,
  data,
  failed,
  placeBlocked,
}: {
  active: boolean;
  data: V2Response | null | undefined;
  failed: boolean;
  placeBlocked: boolean;
}): boolean {
  if (!active || failed || placeBlocked) return false;
  return v2Results(data, []) === null;
}

export function nearbyNote({
  nearby,
  resultCount,
  page,
}: {
  nearby: string | undefined;
  resultCount: number;
  page: number;
}): string | undefined {
  return nearby === 'none' && resultCount > 0 && page === 1
    ? "We didn't find good matches nearby. These are the best matches for you."
    : undefined;
}

export type ResultsNote =
  | { kind: 'weakMatch'; text: string; number: string }
  | { kind: 'nearby'; text: string };

export type ResultsNoteState = {
  weakMatch: boolean;
  resultCount: number;
  matchCount: number;
  page: number;
  contactNumber: string | undefined;
  failed: boolean;
};

export function resultsNoteOf(
  data: Pick<V2Response, 'nearby'> | null | undefined,
  {
    weakMatch,
    resultCount,
    matchCount,
    page,
    contactNumber,
    failed,
  }: ResultsNoteState,
): ResultsNote | undefined {
  if (!failed) {
    const weakMatchText =
      page === 1
        ? weakMatchNoteWithHits({ weakMatch, resultCount: matchCount })
        : undefined;
    if (weakMatchText) {
      return {
        kind: 'weakMatch',
        text: weakMatchText,
        number: contactNumberOf(contactNumber),
      };
    }
    const nearText = nearbyNote({ nearby: data?.nearby, resultCount, page });
    if (nearText) return { kind: 'nearby', text: nearText };
  }
  return undefined;
}

export function helpsWithItems(
  matched: readonly string[] | undefined,
  picked: readonly string[],
  labels: ReadonlyMap<string, string>,
) {
  const byTopNeed = new Map<string, string[]>();
  for (const code of matched ?? []) {
    const top = topNeedOf(code);
    byTopNeed.set(top, [...(byTopNeed.get(top) ?? []), code]);
  }
  return [...byTopNeed].flatMap(([top, codes]) => {
    const name = [top, ...codes].map((c) => labels.get(c)).find(Boolean);
    const highlight = codes.some((c) =>
      picked.some((pick) => needCovers(pick, c)),
    );
    return name ? [{ key: top, name, highlight }] : [];
  });
}
