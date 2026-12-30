// Server-only. Not a `'use server'` module, which would make every export a public endpoint
// (docs/public-endpoint-protection.md). Client components call `serverActions/resources`.
import dayjs from 'dayjs';
import { cache } from 'react';

import { resourceApiClient } from '@/lib/api/clients';
import type { TransformedResourceOpenApiDto } from '@/lib/api/generated/data-contracts';
import type { Resource, ServiceArea } from '@/types/resource';
import { ensureUrlProtocol } from '@/utils';
import { getApiHeaders } from '@/lib/api';
import { analyticsContextHeaders } from '@/lib/analytics-context/context-headers';

import { resourceNavHeaders } from '../lib/nav-from/nav-from';

const RESOURCE_BATCH_LIMIT = 100;

function transformApiResource(data: TransformedResourceOpenApiDto): Resource {
  const facetsEnMap = new Map(
    data?.facetsEn?.map((facet) => [facet.code, facet]) ?? [],
  );

  return {
    id: data.serviceAtLocationId ?? data._id,
    serviceAtLocationId: data?.serviceAtLocationId ?? null,
    _id: data?._id ?? null,
    originalId: data?.originalId ?? null,
    tenantId: data?.tenant_id ?? null,
    alert: data?.translation?.alert ?? null,
    alertStartDate: data?.translation?.alertStartDate ?? null,
    serviceName: data?.translation?.serviceName ?? null,
    attribution: data?.attribution ?? null,
    name: data?.translation?.displayName ?? data?.displayName ?? null,
    locationName: data?.locationName ?? null,
    description: data?.translation?.serviceDescription ?? null,
    phone:
      data?.phone ??
      data?.displayPhoneNumber ??
      data?.phoneNumbers?.find((p) => p.rank === 1 && p.type === 'voice')
        ?.number ??
      null,
    website: ensureUrlProtocol(data?.website),
    address:
      data?.address ??
      data?.addresses?.find((a) => a.rank === 1)?.address_1 ??
      null,
    addresses: data?.addresses ?? null,
    phoneNumbers: data?.translation?.phoneNumbers ?? data?.phoneNumbers ?? null,
    email: data?.email ?? null,
    hours: data?.translation?.hours ?? null,
    hoursDescription: data?.translation?.hoursDescription ?? null,
    languages: data?.translation?.languages ?? null,
    interpretationServices: data?.translation?.interpretationServices ?? null,
    applicationProcess: data?.translation?.applicationProcess ?? null,
    fees: data?.translation?.fees ?? null,
    requiredDocuments: data?.translation?.requiredDocuments ?? null,
    eligibilities: data?.translation?.eligibilities ?? null,
    serviceAreaName: data?.serviceAreaName ?? null,
    categories: data?.translation?.taxonomies ?? null,
    lastAssuredOn: data?.lastAssuredDate
      ? dayjs(data.lastAssuredDate).format('MM/DD/YYYY')
      : '',
    location: data?.location?.coordinates
      ? {
          coordinates: data.location.coordinates,
        }
      : null,
    organizationName: data?.organizationName ?? null,
    organizationAlternateName: data?.organizationAlternateName ?? null,
    organizationDescription: data?.translation?.organizationDescription ?? null,
    organizationUrl: data?.organizationUrl ?? null,
    serviceArea: (data?.serviceArea as ServiceArea) ?? null,
    serviceAreaDescription: data?.translation?.serviceAreaDescription ?? null,
    transportation: data?.translation?.transportation ?? null,
    accessibility: data?.translation?.accessibility ?? null,
    facets:
      data?.translation?.facets?.map((facet) => {
        const englishFacet = facetsEnMap.get(facet.code ?? '');
        return {
          ...facet,
          taxonomyNameEn: englishFacet?.taxonomyName,
          termNameEn: englishFacet?.termName,
        };
      }) ?? null,
    attributeValues: data?.translation?.attributeValues ?? null,
    linkQualityUrls:
      data?.translation?.linkQualityUrls
        ?.map((qualityLink) => {
          const normalizedUrl = ensureUrlProtocol(qualityLink.url);

          if (!normalizedUrl) {
            return null;
          }

          return {
            ...qualityLink,
            url: normalizedUrl,
          };
        })
        .filter((qualityLink) => qualityLink !== null) ?? null,
    contacts: data?.translation?.contacts ?? null,
  };
}

function chunkIds(ids: string[], chunkSize: number): string[][] {
  const chunks: string[][] = [];

  for (let index = 0; index < ids.length; index += chunkSize) {
    chunks.push(ids.slice(index, index + chunkSize));
  }

  return chunks;
}

async function fetchResourcesIndividually(
  ids: string[],
  locale: string,
  tenantId: string,
): Promise<Record<string, Resource>> {
  const resources = await Promise.all(
    ids.map(async (id) => {
      const resource = await getResource(id, locale, tenantId).catch(
        () => null,
      );
      return resource ? ([id, resource] as const) : null;
    }),
  );

  return Object.fromEntries(
    resources.filter(
      (entry): entry is readonly [string, Resource] => entry !== null,
    ),
  );
}

/**
 * Not cached in memory or Redis: a resource detail page is mostly a one-off
 * visit (each bot crawl hits a different id), so a cache costs Redis memory
 * and a round trip on nearly every request for almost no hits
 * (docs/caching.md). React `cache()` below still dedupes the page and its
 * `generateMetadata` within one request.
 */
async function fetchAndTransformResourceOrigin(
  id: string,
  locale: string,
  tenantId: string,
  originalId: boolean,
  searchId?: string,
  rank?: number,
  entry?: string,
): Promise<Resource | null> {
  const args = {
    id,
    locale,
    tenant_id: tenantId,
  } as const;
  const headers = {
    ...(await getApiHeaders(tenantId, locale)),
    ...(await analyticsContextHeaders(tenantId, locale)),
    ...resourceNavHeaders(searchId, rank, entry),
  };

  const response = await (originalId
    ? resourceApiClient.resourceControllerGetResourceByOriginalId(args, {
        headers,
      })
    : resourceApiClient.resourceControllerGetResourceById(args, {
        headers,
      }));

  return transformApiResource(response.data);
}

// Primitive arguments only: React `cache()` compares arguments by identity, so
// an options object would miss on every call. This dedupes the fetch shared
// by a page and its `generateMetadata` within one request.
const fetchAndTransformResource = cache(fetchAndTransformResourceOrigin);

/** Not cached, like a single resource (docs/caching.md). */
async function fetchAndTransformResourcesBatch(
  ids: string[],
  locale: string,
  tenantId: string,
): Promise<Record<string, Resource>> {
  const response = await resourceApiClient.resourceControllerGetResourcesBatch(
    { locale, tenant_id: tenantId, view: 'list' },
    { ids },
    { headers: await getApiHeaders(tenantId, locale) },
  );

  const data = response.data;

  if (!data?.data) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(data.data).map(([id, resource]) => [
      id,
      transformApiResource(resource),
    ]),
  );
}

/**
 * `searchId` and `rank`: the result click that opened the resource page (`nav-from`, docs/nav-from.md),
 * sent as `x-search-id` and `x-rank` after validation. `entry`: how the visitor reached the page
 * (`resourcePageEntry`), sent as `x-entry`; left out by calls that are not a page view (printing, batch
 * fallback), which Norse-API then records with a null entry. The page and its `generateMetadata` must pass
 * the same values, or React `cache()` fetches twice.
 */
export async function getResource(
  id: string,
  locale: string,
  tenantId: string,
  searchId?: string,
  rank?: number,
  entry?: string,
): Promise<Resource | null> {
  return fetchAndTransformResource(
    id,
    locale,
    tenantId,
    false,
    searchId,
    rank,
    entry,
  );
}

export async function getResourceByOriginalId(
  originalId: string,
  locale: string,
  tenantId: string,
): Promise<Resource | null> {
  return fetchAndTransformResource(originalId, locale, tenantId, true);
}

/** Many resources, for lists and PDFs: without `serviceArea` (`view=list`, null here). */
export async function getResources(
  ids: string[],
  locale: string,
  tenantId: string,
): Promise<Resource[]> {
  if (ids.length === 0) {
    return [];
  }

  const uniqueIds = [...new Set(ids)];
  const chunks = chunkIds(uniqueIds, RESOURCE_BATCH_LIMIT);

  const settledChunks = await Promise.allSettled(
    chunks.map((chunk) =>
      fetchAndTransformResourcesBatch(chunk, locale, tenantId),
    ),
  );

  const resourcesById: Record<string, Resource> = {};
  const fallbackChunks: string[][] = [];

  settledChunks.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      Object.assign(resourcesById, result.value);
      return;
    }

    fallbackChunks.push(chunks[index]);
  });

  if (fallbackChunks.length > 0) {
    const fallbackMaps = await Promise.all(
      fallbackChunks.map((chunk) =>
        fetchResourcesIndividually(chunk, locale, tenantId),
      ),
    );

    fallbackMaps.forEach((chunkMap) => {
      Object.assign(resourcesById, chunkMap);
    });
  }

  return ids
    .map((id) => resourcesById[id] ?? null)
    .filter((resource): resource is Resource => resource !== null);
}
