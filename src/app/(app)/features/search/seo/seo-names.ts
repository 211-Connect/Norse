import { regionApiClient, taxonomyApiClient } from '@/lib/api/clients';
import { getApiHeaders } from '@/lib/api';
import type { LandingRegion } from '@/app/(app)/features/landing-pages/lib/types';
import {
  ONE_HOUR,
  ONE_WEEK,
  stableHash,
  withCache,
} from '@/utilities/withCache';

/** The Elasticsearch answer `GET /taxonomy/term` passes through. */
type TermsAnswer = {
  hits?: { hits?: { _source?: { code?: string; name?: string } }[] };
};

/** Names in the order of `codes`, null for a code the answer does not have. */
export function namesFromTerms(
  answer: TermsAnswer | null | undefined,
  codes: readonly string[],
): (string | null)[] {
  const hits = answer?.hits?.hits;
  // Norse-API answers 200 with `{}` when Elasticsearch fails.
  if (!Array.isArray(hits))
    throw new Error('Taxonomy names answer has no hits');
  const names = new Map(
    hits.map(({ _source }) => [_source?.code, _source?.name]),
  );
  return codes.map((code) => names.get(code)?.trim() || null);
}

const allKnown = (names: unknown) =>
  Array.isArray(names) && names.every(Boolean);

/**
 * The taxonomy names of `codes` in the locale. They change with a taxonomy
 * release, so they are kept a week; an unknown code is asked again after an
 * hour.
 */
export async function getTaxonomyNames(
  tenantId: string,
  locale: string,
  codes: readonly string[],
): Promise<(string | null)[]> {
  return (
    (await withCache(
      `taxonomy_names:${tenantId}:${locale}:${stableHash(codes)}`,
      async () => {
        const { data } =
          await taxonomyApiClient.taxonomyControllerGetTaxonomyTermsByCode(
            { terms: codes },
            // The spec has no response type, so the client would not parse it.
            {
              headers: await getApiHeaders(tenantId, locale),
              format: 'json',
            },
          );
        return namesFromTerms(data, codes);
      },
      {
        redis: true,
        memory: true,
        ttl: (names) => (allKnown(names) ? ONE_WEEK : ONE_HOUR),
      },
    )) ?? []
  );
}

export type NamedRegion = Pick<LandingRegion, 'name' | 'state'> & {
  type: LandingRegion['type'] | 'zip';
};

/**
 * A region's name without its outline (`region_area` keeps that, up to
 * megabytes). The same for every tenant, and only a reseed changes it.
 */
export async function getRegionName(
  tenantId: string,
  id: string,
): Promise<NamedRegion | null> {
  return withCache(
    `region_name:${id}`,
    async () => {
      const { data } = await regionApiClient.regionPublicControllerGet(
        { id },
        { headers: await getApiHeaders(tenantId) },
      );
      return data?.name
        ? { type: data.type, name: data.name, state: data.state }
        : null;
    },
    { redis: true, memory: true, ttl: ONE_WEEK },
  );
}
