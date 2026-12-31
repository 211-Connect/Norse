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

/** A result of the new answer keeps its own field names; only `id` is `_id`. */
export const hitOf = ({ id, address, ...result }: V2FlatResult): V2Hit => {
  const filled = withoutEmpty(address ?? {});
  return {
    ...withoutEmpty(result),
    ...(Object.keys(filled).length > 0 && { address: filled }),
    _id: id,
  } as V2Hit;
};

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
    ...(crisis_more && { crisis_more: crisis_more.map(hitOf) }),
    search: {
      hits: {
        total: total_items ?? results.length,
        hits: results.map(hitOf),
      },
    },
    clarification: {
      rules_version: answer.rules_version,
      questions: questions.map((q) => pageQuestionOf(q, state) as V2Question),
    },
  };
}
