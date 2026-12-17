import { cache } from 'react';

import {
  readyMadeAreas,
  visitorAreaId,
} from '@/app/(app)/features/guides/lib/ready-made';
import type {
  GuideAreaLookup,
  GuideReadyMadeCheck,
  GuidesData,
  GuideTemplateForPreview,
  ReadyMadeArea,
  SavedLocation,
} from '@/app/(app)/features/guides/lib/types';
import {
  USER_PREF_DISTRICT,
  USER_PREF_PLACE,
  USER_PREF_REGION,
  USER_PREF_REGION_ID,
} from '@/app/(app)/shared/lib/constants';
import { getGuides, getGuideTemplateForPreview } from '@/lib/cms/guides';
import { ONE_DAY, ONE_HOUR, withCache } from '@/utilities/withCache';

/**
 * Guides from the CMS, cached (docs/guides.md, "Caching"): memory for a
 * minute, Redis for an hour, cleared on save.
 */

const EMPTY: GuidesData = { guides: [], areas: [] };

/** The tenant's published guides and choosable areas, in `locale`. */
export const getGuidesData = cache(
  async (tenantId: string, locale: string): Promise<GuidesData> =>
    (await withCache(
      `guides:${tenantId}:${locale}`,
      () => getGuides(tenantId, locale),
      { redis: true, memory: true, ttl: ONE_HOUR },
    )) ?? EMPTY,
);

/** A published guide's searches, or null when there is none. */
export const getGuideTemplate = cache(
  async (
    tenantId: string,
    locale: string,
    templateId: number,
  ): Promise<GuideTemplateForPreview | null> =>
    (await withCache(
      `guide_template:${tenantId}:${locale}:${templateId}`,
      () => getGuideTemplateForPreview(tenantId, templateId, locale),
      { redis: true, memory: true, ttl: ONE_HOUR },
    )) ?? null,
);

/**
 * Values only the ready-made job writes (docs/guides.md, "Ready-made
 * guides"): read from Redis, kept in memory for a minute, never filled here.
 */
const jobWritten = {
  redis: true,
  redisWrite: false,
  memory: true,
  ttl: ONE_DAY,
};

/** The ready-made job's last result for the tenant, or null. */
export const getReadyMadeCheck = cache(
  async (tenantId: string): Promise<GuideReadyMadeCheck | null> =>
    (await withCache<GuideReadyMadeCheck | null>(
      `guide_ready:${tenantId}`,
      async () => null,
      jobWritten,
    )) ?? null,
);

/** The tenant's listed areas that have ready-made guides. */
export const getReadyMadeAreas = cache(
  async (tenantId: string, data: GuidesData): Promise<ReadyMadeArea[]> => {
    if (data.guides.length === 0) return [];
    return readyMadeAreas(await getReadyMadeCheck(tenantId), data);
  },
);

/** The listed area for the visitor's saved search location, or null. */
export async function getVisitorAreaId(
  tenantId: string,
  data: GuidesData,
  saved: SavedLocation,
): Promise<string | null> {
  if (data.areas.length === 0) return null;
  const direct = visitorAreaId(saved, data.areas, null);
  if (direct) return direct;
  if (!saved.regionId && !saved.place && !saved.district) return null;
  const lookup = await withCache<GuideAreaLookup | null>(
    `guide_area_lookup:${tenantId}`,
    async () => null,
    jobWritten,
  );
  return visitorAreaId(saved, data.areas, lookup);
}

/** `user-pref-*` cookie values, raw or URI-encoded. */
function cookieValue(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** What a page hands `GuidesProvider` besides the guides. */
export async function getGuidesExtras(
  tenantId: string,
  data: GuidesData,
  cookies: Record<string, string | undefined>,
): Promise<{ readyMade: ReadyMadeArea[]; visitorAreaId: string | null }> {
  const [readyMade, visitorAreaId] = await Promise.all([
    getReadyMadeAreas(tenantId, data),
    getVisitorAreaId(tenantId, data, {
      regionId: cookieValue(cookies[USER_PREF_REGION_ID]),
      place: cookieValue(cookies[USER_PREF_PLACE]),
      district: cookieValue(cookies[USER_PREF_DISTRICT]),
      region: cookieValue(cookies[USER_PREF_REGION]),
    }),
  ]);
  return { readyMade, visitorAreaId };
}
