import type { V2Hit, V2Response } from './v2-contract';
import { totalOf, v2FilterPairs, withoutNX } from './v2-contract';
import { v2ParamValue } from './v2-request';
import { organizationFilterOf } from './v2-organization-line';

export const SEED_LIMIT = 25;

const SHORT_TEXT_MAX = 220;

export type SeedHit = {
  id: string;
  name: string;
  organization: string | null;
  text: string | null;
  href: string;
};

export type V2Seed = {
  tenantId: string;

  callString: string;
  data: V2Response;

  fetchedAt: number;
};

const str = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

const obj = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

export function shortText(text: string, max = SHORT_TEXT_MAX): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:]+$/, '')}…`;
}

export const hitHref = (id: string) => `/search/${encodeURIComponent(id)}`;

/** The texts of a hit of the old shape. Delete with that shape. */
function oldShapeTexts(hit: V2Hit) {
  const source = obj(hit._source);
  const service = obj(source.service);
  const organization = obj(source.organization);
  return {
    name: str(service.name) ?? str(source.name),
    organization:
      str(organization.name) ??
      str(organization.alternate_name) ??
      str(source.name),
    text:
      str(service.summary) ??
      str(service.short_description) ??
      str(service.description),
  };
}

const seedTexts = (hit: V2Hit) => ({
  name: str(hit.service_own_name) ?? str(hit.service_name),
  organization:
    str(hit.organization_name) ??
    str(hit.organization_alternate_name) ??
    str(hit.service_name),
  text: str(hit.service_summary) ?? str(hit.service_description),
});

export function seedHits(
  response: V2Response | null | undefined,
  limit = SEED_LIMIT,
): SeedHit[] {
  const hits = response?.search?.hits?.hits ?? [];
  const out: SeedHit[] = [];
  for (const hit of hits) {
    const {
      name,
      organization: org,
      text,
    } = hit._source ? oldShapeTexts(hit) : seedTexts(hit);
    if (!hit._id || !name) continue;
    out.push({
      id: String(hit._id),
      name,
      organization: org && org !== name ? org : null,
      text: text ? shortText(text) : null,
      href: hitHref(String(hit._id)),
    });
    if (out.length >= limit) break;
  }
  return out;
}

export const seedTotal = (response: V2Response | null | undefined) =>
  response ? totalOf(response) : 0;

export const seedMatches = (
  seed: Pick<V2Seed, 'tenantId' | 'callString'> | null | undefined,
  tenantId: string | undefined,
  callString: string,
): boolean =>
  Boolean(seed) &&
  seed!.tenantId === tenantId &&
  seed!.callString === callString;

const CALL_KEYS = [
  'query',
  'needs',
  'not_needed',
  'unanswered',
  'passed_needs',
  'urgency',
  'crisis',
  'clarify',
  'taxonomy',
  'location',
  'coords',
  'distance',
  'town',
  'autocorrect',
  'page',
  'sort',
  'relevance_cutoff',
] as const;

const TEXT_KEYS: readonly string[] = [
  'query',
  'needs',
  'not_needed',
  'unanswered',
  'passed_needs',
  'urgency',
  'crisis',
  'clarify',
  'town',
  'autocorrect',
  'relevance_cutoff',
];

export function v2CallString(
  params: Pick<URLSearchParams, 'get' | 'entries'>,
  {
    includePins = false,
    tab,
    withTabs = true,
  }: { includePins?: boolean; tab?: string; withTabs?: boolean } = {},
): string {
  const call = new URLSearchParams();
  const oneOrganization = organizationFilterOf(params) !== null;
  for (const key of CALL_KEYS) {
    if (oneOrganization && TEXT_KEYS.includes(key)) continue;
    const raw = v2ParamValue(params, key);
    const value = key === 'needs' ? withoutNX(raw) : raw;
    if (value) call.set(key, value);
  }

  if (call.get('sort') === 'distance' && !call.has('coords')) {
    call.delete('sort');
  }

  for (const [key, value] of v2FilterPairs(params)) call.append(key, value);
  if (tab) call.set('need_tab', tab);
  else if (withTabs && call.get('needs')) {
    call.set('tabs', 'need');
  }
  if (includePins) call.set('include_pins', 'true');
  return call.toString();
}
