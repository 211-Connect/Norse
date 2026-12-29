import { formatAddressForDisplay } from '@/app/(app)/shared/lib/utils';
import type { ResultType } from '@/app/(app)/shared/store/results';
import { transformFacetsToArray } from '@/app/(app)/shared/utils/toFacetsWithTranslation';
import { toResultTaxonomies } from '@/app/(app)/shared/utils/toResultTaxonomies';
import { ensureUrlProtocol } from '@/utils';

import {
  crisisPinsOf,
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

/** The card facts of a hit of the old shape. Delete with that shape. */
function oldShapeFacts(hit: V2Hit) {
  const source = obj(hit._source);
  const service = obj(source.service);
  const location = obj(source.location);
  const organization = obj(source.organization);
  return {
    id: source.service_at_location_id ?? null,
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
    address: formatAddressForDisplay(location.physical_address),
    location: location.point ?? null,
    virtual: obj(location.physical_address).type === 'virtual' || null,
    taxonomies: toResultTaxonomies(source.taxonomies),
    eligibility: service.eligibility ?? null,
    applicationProcess: service.application_process ?? null,
    hours: source.schedule ?? null,
    attributeValues: source.attribute_values ?? null,
    facets: source.facets,
  };
}

function cardFacts(hit: V2Hit) {
  const hasPoint = typeof hit.lat === 'number' && typeof hit.lng === 'number';
  return {
    id: hit.service_at_location_id,
    alert: hit.service_alert,
    alertStartDate: hit.service_alert_start_date,
    priority: hit.priority,
    serviceName: hit.service_own_name,
    attribution: hit.attribution,
    name: hit.service_name,
    locationName: hit.location_name,
    organizationAlternateName: hit.organization_alternate_name,
    summary: hit.service_summary,
    description: hit.service_description,
    phone: hit.phone,
    website: ensureUrlProtocol(hit.url),
    address: formatAddressForDisplay(hit.address),
    location: hasPoint
      ? { type: 'Point', coordinates: [hit.lng, hit.lat] }
      : null,
    virtual: hit.address?.type === 'virtual' || null,
    taxonomies: toResultTaxonomies(hit.taxonomies),
    eligibility: hit.eligibility,
    applicationProcess: hit.application_process,
    hours: hit.schedule,
    attributeValues: hit.attribute_values,
    facets: hit.facets,
  };
}

export function hitToResult(
  hit: V2Hit,
  facetDefinitions: Record<string, Record<string, string>> = {},
  locale = 'en',
): ResultType {
  const facts = hit._source ? oldShapeFacts(hit) : cardFacts(hit);
  const facets = transformFacetsToArray(facts.facets, facetDefinitions, locale);
  const result = {
    ...facts,
    _id: hit._id,
    distanceMiles: hit.distance_miles ?? null,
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

export function crisisMoreResults(
  data: V2Response | null | undefined,
  locale = 'en',
  exclude: readonly string[] = [],
): ResultType[] {
  const hits = data?.crisis_more;
  if (!Array.isArray(hits)) return [];
  const facetDefinitions = facetDefinitionsOf(data, locale);
  return hits
    .filter((hit) => !exclude.includes(hit._id))
    .map((hit) => hitToResult(hit, facetDefinitions, locale));
}

export function foldFollowers(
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
    results: foldFollowers(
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
  hits: Parameters<typeof crisisPinsOf>[0],
): number {
  const pins = new Set(crisisPinsOf(hits));
  return results.filter((result) => !pins.has(result._id)).length;
}

export function weakNoteWithHits({
  weak,
  resultCount,
}: {
  weak: boolean;
  resultCount: number;
}): string | undefined {
  return weak && resultCount > 0 ? 'Few good results.' : undefined;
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
  | { kind: 'town'; line: TypedTownLine }
  | { kind: 'weak'; text: string; number: string }
  | { kind: 'nearby'; text: string };

export type ResultsNoteState = {
  weak: boolean;
  resultCount: number;
  matchCount: number;
  page: number;
  contactNumber: string | undefined;
  loading: boolean;
};

export function resultsNoteOf(
  data:
    | Pick<V2Response, 'nearby' | 'location_used' | 'location_note'>
    | null
    | undefined,
  {
    weak,
    resultCount,
    matchCount,
    page,
    contactNumber,
    loading,
  }: ResultsNoteState,
): ResultsNote | undefined {
  const line = typedTownLine(data);
  if (line?.kind === 'offer') return { kind: 'town', line };
  if (!loading) {
    const weakText =
      page === 1
        ? weakNoteWithHits({ weak, resultCount: matchCount })
        : undefined;
    if (weakText) {
      return { kind: 'weak', text: weakText, number: contactNumber ?? '211' };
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
