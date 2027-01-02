import { CALL_KEYS, TEXT_KEYS } from './search-params-table';
import type { V2Response } from './v2-contract';
import { v2FilterPairs, withoutNX } from './v2-contract';
import { v2ParamValue } from './v2-request';
import { organizationFilterOf } from './v2-organization-line';

export type V2Seed = {
  tenantId: string;

  callString: string;
  data: V2Response;

  fetchedAt: number;
};

export const seedMatches = (
  seed: Pick<V2Seed, 'tenantId' | 'callString'> | null | undefined,
  tenantId: string | undefined,
  callString: string,
): boolean =>
  Boolean(seed) &&
  seed!.tenantId === tenantId &&
  seed!.callString === callString;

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
