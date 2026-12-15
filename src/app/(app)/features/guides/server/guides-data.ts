import { cache } from 'react';

import type {
  GuidesData,
  GuideTemplateForPreview,
} from '@/app/(app)/features/guides/lib/types';
import { getGuides, getGuideTemplateForPreview } from '@/lib/cms/guides';
import { ONE_HOUR, withCache } from '@/utilities/withCache';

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
