import { legacyBlocksOf, type V2NewBlocks } from './v2-answer-blocks';
import { pageQuestionOf, type V2AnswerQuestion } from './v2-answer-questions';
import type { V2Hit, V2Hotline, V2Question, V2Response } from './v2-contract';

export type V2FlatResult = {
  id: string;
  service_name?: string;
  organization_name?: string;
  phone?: string;
  url?: string;
  email?: string;
  schedule?: string;
  description?: string;
  eligibility?: string;
  application_process?: string;
  address?: Record<string, string>;
  lat?: number | null;
  lng?: number | null;
  summary?: string;
  attribution?: string;
  tenant_id?: string;
  service_id?: string;
  service_at_location_id?: string;
  service_area_id?: string;
  service_own_name?: string;
  service_description?: string;
  service_summary?: string;
  service_alert?: string;
  service_alert_start_date?: string;
  service_alternate_name?: string;
  location_name?: string;
  location_alternate_name?: string;
  location_description?: string;
  location_summary?: string;
  organization_id?: string;
  organization_alternate_name?: string;
  organization_description?: string;
  organization_summary?: string;
  taxonomies?: unknown[];
  taxonomy_names?: Record<string, unknown>;
  facets?: Record<string, unknown>;
  attribute_values?: Record<string, unknown>;
  priority?: number | null;
  minimum_age?: number | null;
  maximum_age?: number | null;
  pinned?: boolean;
  distance_miles?: number;
  sort?: (number | string)[] | null;
  matched_needs?: string[];
  group_key?: string;
  folded?: true;
  group_size?: number;
  group_total?: number;
  crisis_pin?: true;
  in_results?: boolean;
};

type FlatAnswer = Omit<V2Response, 'search' | 'clarification' | 'crisis_more'> &
  V2NewBlocks & {
    total_items?: number;
    results: V2FlatResult[];
    crisis_more?: V2FlatResult[];
    questions: V2AnswerQuestion[];
    phone_line?: V2Hotline;
    debug?: Record<string, unknown>;
  };

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object';

export const isFlatAnswer = (body: unknown): body is FlatAnswer => {
  if (!isObject(body)) return false;
  return Array.isArray(body.results) && Array.isArray(body.questions);
};

const withoutEmpty = (value: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== '' && v != null),
  );

const asLegacySource = (result: V2FlatResult): Record<string, unknown> => {
  const hasPoint =
    typeof result.lat === 'number' && typeof result.lng === 'number';
  const address = withoutEmpty(result.address ?? {});
  return withoutEmpty({
    id: result.id,
    name: result.service_name,
    description: result.description,
    summary: result.summary,
    phone: result.phone,
    url: result.url,
    email: result.email,
    schedule: result.schedule,
    attribution: result.attribution,
    tenant_id: result.tenant_id,
    service_id: result.service_id,
    service_at_location_id: result.service_at_location_id,
    service_area_id: result.service_area_id,
    taxonomies: result.taxonomies,
    taxonomy_names: result.taxonomy_names,
    facets: result.facets,
    attribute_values: result.attribute_values,
    priority: result.priority,
    minimum_age: result.minimum_age,
    maximum_age: result.maximum_age,
    pinned: result.pinned,
    service: withoutEmpty({
      name: result.service_own_name,
      description: result.service_description,
      summary: result.service_summary,
      alert: result.service_alert,
      alert_start_date: result.service_alert_start_date,
      alternate_name: result.service_alternate_name,
      eligibility: result.eligibility,
      application_process: result.application_process,
    }),
    organization: withoutEmpty({
      id: result.organization_id,
      name: result.organization_name,
      alternate_name: result.organization_alternate_name,
      description: result.organization_description,
      summary: result.organization_summary,
    }),
    location: withoutEmpty({
      name: result.location_name,
      alternate_name: result.location_alternate_name,
      description: result.location_description,
      summary: result.location_summary,
      physical_address: Object.keys(address).length ? address : undefined,
      point: hasPoint
        ? { type: 'Point', coordinates: [result.lng, result.lat] }
        : undefined,
    }),
  });
};

export const legacyHitOf = (result: V2FlatResult): V2Hit => ({
  _id: result.id,
  _source: asLegacySource(result),
  ...withoutEmpty({
    matched_needs: result.matched_needs,
    group_key: result.group_key,
    folded: result.folded,
    group_size: result.group_size,
    group_total: result.group_total,
    crisis_pin: result.crisis_pin,
    in_results: result.in_results,
    distance_miles: result.distance_miles,
    sort: result.sort,
  }),
});

export function legacyBodyOf(answer: FlatAnswer): V2Response {
  const {
    results,
    total_items,
    debug: _debug,
    questions,
    phone_line: _phoneLine,
    location: _location,
    crisis_more,
    ...rest
  } = answer;
  const blocks = legacyBlocksOf(answer);
  const state = {
    weakMatch: blocks.weak_match === true,
    urgencyInUse: answer.intent?.urgency?.state === 'use',
  };
  return {
    ...rest,
    ...blocks,
    ...(crisis_more && { crisis_more: crisis_more.map(legacyHitOf) }),
    search: {
      hits: {
        total: total_items ?? results.length,
        hits: results.map(legacyHitOf),
      },
    },
    clarification: {
      rules_version: answer.rules_version,
      questions: questions.map((q) => pageQuestionOf(q, state) as V2Question),
    },
  };
}
