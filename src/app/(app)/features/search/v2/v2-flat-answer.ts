import {
  legacyBlocksOf,
  NO_INTENT,
  type V2NewBlocks,
} from './v2-answer-blocks';
import type { V2Hit, V2Response } from './v2-contract';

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
  address?: string;
  lat?: number | null;
  lng?: number | null;
  distance_miles?: number;
  matched_needs?: string[];
  group_key?: string;
  folded?: true;
  group_size?: number;
  group_total?: number;
  crisis_pin?: true;
};

type FlatAnswer = Omit<
  V2Response,
  'search' | 'clarification' | 'intent' | 'crisis_more'
> &
  Partial<Pick<V2Response, 'intent'>> &
  V2NewBlocks & {
    total_items?: number;
    results: V2FlatResult[];
    crisis_more?: V2FlatResult[];
    clarification: Omit<V2Response['clarification'], 'rules_version'> &
      Partial<Pick<V2Response['clarification'], 'rules_version'>>;
    debug?: Record<string, unknown>;
  };

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object';

export const isFlatAnswer = (body: unknown): body is FlatAnswer => {
  if (!isObject(body)) return false;
  const clarification = body.clarification;
  return (
    Array.isArray(body.results) &&
    isObject(clarification) &&
    Array.isArray(clarification.questions)
  );
};

const withoutEmpty = <T extends Record<string, unknown>>(value: T) =>
  Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== '' && v != null),
  ) as Partial<T>;

const asLegacySource = (result: V2FlatResult): Record<string, unknown> => {
  const hasPoint =
    typeof result.lat === 'number' && typeof result.lng === 'number';
  return withoutEmpty({
    id: result.id,
    name: result.service_name,
    phone: result.phone,
    url: result.url,
    email: result.email,
    schedule: result.schedule,
    service: withoutEmpty({
      name: result.service_name,
      description: result.description,
      eligibility: result.eligibility,
      application_process: result.application_process,
    }),
    organization: withoutEmpty({ name: result.organization_name }),
    location: withoutEmpty({
      physical_address: result.address
        ? { address_1: result.address }
        : undefined,
      point: hasPoint
        ? { type: 'Point', coordinates: [result.lng, result.lat] }
        : undefined,
    }),
  });
};

export const legacyHitOf = (result: V2FlatResult): V2Hit => {
  const { id, ...flags } = result;
  return {
    _id: id,
    _source: asLegacySource(result),
    ...withoutEmpty({
      matched_needs: flags.matched_needs,
      group_key: flags.group_key,
      folded: flags.folded,
      group_size: flags.group_size,
      group_total: flags.group_total,
      crisis_pin: flags.crisis_pin,
      distance_miles: flags.distance_miles,
    }),
  };
};

export function legacyBodyOf(answer: FlatAnswer): V2Response {
  const {
    results,
    total_items,
    debug: _debug,
    clarification,
    understood: _understood,
    location: _location,
    notices: _notices,
    crisis_more,
    ...rest
  } = answer;
  return {
    ...rest,
    intent: answer.intent ?? NO_INTENT,
    ...legacyBlocksOf(answer),
    ...(crisis_more && { crisis_more: crisis_more.map(legacyHitOf) }),
    search: {
      hits: {
        total: total_items ?? results.length,
        hits: results.map(legacyHitOf),
      },
    },
    clarification: {
      ...clarification,
      rules_version: clarification.rules_version ?? answer.rules_version,
    },
  };
}
