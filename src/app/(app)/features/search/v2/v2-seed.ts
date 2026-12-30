import type { V2Response } from './v2-contract';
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
};

const seenAt = new WeakMap<V2Seed, number>();

/**
 * When this browser first saw the seed, by its own clock. The server's time would make a fresh answer look
 * stale on a device whose clock runs ahead, or when hydration comes late: a second, recorded search.
 */
export function seedSeenAt(seed: V2Seed, now = Date.now()): number {
  const seen = seenAt.get(seed) ?? now;
  seenAt.set(seed, seen);
  return seen;
}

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

export function seedHits(
  response: V2Response | null | undefined,
  limit = SEED_LIMIT,
): SeedHit[] {
  const hits = response?.search?.hits?.hits ?? [];
  const out: SeedHit[] = [];
  for (const hit of hits) {
    const source = obj(hit._source);
    const service = obj(source.service);
    const organization = obj(source.organization);
    const name = str(service.name) ?? str(source.name);
    if (!hit._id || !name) continue;
    const org =
      str(organization.name) ??
      str(organization.alternate_name) ??
      str(source.name);
    const text =
      str(service.summary) ??
      str(service.short_description) ??
      str(service.description);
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
  // `searchLinkCorrectionMiddleware` adds the saved radius to `/search` even without a place. It means
  // nothing there, and would make the guide's search on `/find` another one, recorded again.
  const hasPlace = Boolean(
    v2ParamValue(params, 'coords') || v2ParamValue(params, 'region'),
  );
  for (const key of CALL_KEYS) {
    if (key === 'distance' && !hasPlace) continue;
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
