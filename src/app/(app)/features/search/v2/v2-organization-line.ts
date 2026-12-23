import type { V2Response } from './v2-contract';

export const ORGANIZATION_NAME_PARAM = 'organization_name';

export type OrganizationLine = { kind: 'offer' | 'on'; name: string };

const WORD = /[\p{L}\p{N}]+/gu;

function typedPhrase(text: string): RegExp | null {
  const words = text.match(WORD);
  return words
    ? new RegExp(
        `(?<![\\p{L}\\p{N}])${words.join('[^\\p{L}\\p{N}]+')}(?![\\p{L}\\p{N}])`,
        'iu',
      )
    : null;
}

const readAsTopic = (data: V2Response) =>
  data.intent.needs.some((need) => need.source === 'inferred');

export function organizationLine(
  data: V2Response | null | undefined,
  params: Pick<URLSearchParams, 'get'>,
): OrganizationLine | null {
  const chosen = params.get(ORGANIZATION_NAME_PARAM);
  if (chosen) return { kind: 'on', name: chosen };
  if (!data?.model_version || params.get('organization_id')) return null;
  if (readAsTopic(data)) return null;
  const phrase = typedPhrase(data.corrected_query ?? data.intent.query ?? '');
  if (!phrase) return null;
  for (const hit of data.search.hits.hits) {
    const organization = hit._source?.organization as
      { name?: string } | undefined;
    const name = organization?.name?.match(phrase)?.[0];
    if (name) return { kind: 'offer', name };
  }
  return null;
}
