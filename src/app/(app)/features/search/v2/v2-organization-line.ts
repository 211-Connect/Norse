import {
  crisisAnswerOf,
  emergencyQuestionOf,
  type V2Changes,
  type V2LocationRegion,
  type V2Response,
} from './v2-contract';
import { pickTownChanges } from './v2-typed-town';

export const ORGANIZATION_NAME_PARAM = 'organization_name';

export type OrganizationLine = {
  kind: 'offer' | 'on';
  name: string;
  typedPlace?: V2LocationRegion;
};

export const organizationFilterOf = (
  params: Pick<URLSearchParams, 'get'>,
): string | null => params.get(ORGANIZATION_NAME_PARAM)?.trim() || null;

const namedOrganizationOf = (data: V2Response) =>
  data.notices?.find((notice) => notice.code === 'organization_named')
    ?.organization_name;

const typedPlaceOf = ({ location_used: used }: V2Response) =>
  used?.source === 'query' ? used.region : undefined;

export function organizationLine(
  data: V2Response | null | undefined,
  params: Pick<URLSearchParams, 'get'>,
): OrganizationLine | null {
  const chosen = organizationFilterOf(params);
  if (chosen) return { kind: 'on', name: chosen };
  if (!data || params.get('organization_id')) return null;
  if (crisisAnswerOf(params) || emergencyQuestionOf(data)) return null;
  const name = namedOrganizationOf(data);
  if (!name) return null;
  const typedPlace = typedPlaceOf(data);
  return { kind: 'offer', name, ...(typedPlace && { typedPlace }) };
}

export const organizationChanges = ({
  kind,
  name,
  typedPlace,
}: OrganizationLine): V2Changes =>
  kind === 'on'
    ? { [ORGANIZATION_NAME_PARAM]: null }
    : {
        ...(typedPlace && pickTownChanges(typedPlace)),
        [ORGANIZATION_NAME_PARAM]: name,
      };
