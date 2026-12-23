import type { V2Response } from './v2-contract';

export const ORGANIZATION_NAME_PARAM = 'organization_name';

export type OrganizationLine = { kind: 'offer' | 'on'; name: string };

export const organizationFilterOf = (
  params: Pick<URLSearchParams, 'get'>,
): string | null => params.get(ORGANIZATION_NAME_PARAM)?.trim() || null;

const namedOrganizationOf = (data: V2Response) =>
  data.notices?.find((notice) => notice.code === 'organization_named')
    ?.organization_name;

export function organizationLine(
  data: V2Response | null | undefined,
  params: Pick<URLSearchParams, 'get'>,
  emergency = false,
): OrganizationLine | null {
  const chosen = organizationFilterOf(params);
  if (chosen) return { kind: 'on', name: chosen };
  if (!data || emergency || params.get('organization_id')) return null;
  const name = namedOrganizationOf(data);
  return name ? { kind: 'offer', name } : null;
}
