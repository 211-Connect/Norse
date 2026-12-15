'use server';

import {
  getGuidesData,
  getGuideTemplate,
} from '@/app/(app)/features/guides/server/guides-data';
import type { GuideArea } from '@/app/(app)/features/guides/lib/types';
import { getApiHeaders, printableGuidesPublicApiClient } from '@/lib/api';
import type { GuidePreviewSectionResponseDto } from '@/lib/api/generated/data-contracts';
import { protectAction } from '@/lib/arcjet-page';
import { createLogger } from '@/lib/logger';
import { ONE_HOUR, stableHash, withCache } from '@/utilities/withCache';

const log = createLogger('make-guide');

/** A made guide stays cached this long; resources change slowly. */
const GUIDE_CONTENT_TTL = 6 * ONE_HOUR;

export type MadeGuide = {
  name: string;
  area: GuideArea;
  sections: GuidePreviewSectionResponseDto[];
  generatedAt: string;
};

export type MakeGuideResult =
  | { ok: true; guide: MadeGuide }
  | { ok: false; error: 'not_found' | 'invalid_area' | 'denied' | 'failed' };

/**
 * Makes a guide for one of the tenant's areas (docs/guides.md): the
 * template's searches run in the area by Norse-API, cached by search, area
 * and locale. `sectionIds` keeps only those sections ("Customize"); empty or
 * absent means all. The tenant comes from the request host, never the client.
 */
export async function makeGuide(
  templateId: number,
  areaId: string,
  locale: string,
  sectionIds?: string[],
): Promise<MakeGuideResult> {
  const { denied, tenantId } = await protectAction({
    route: 'print',
    path: `/${encodeURIComponent(locale)}/guides`,
  });
  if (denied) return { ok: false, error: 'denied' };
  if (!tenantId) return { ok: false, error: 'failed' };

  try {
    const [template, { areas }] = await Promise.all([
      getGuideTemplate(tenantId, locale, templateId),
      getGuidesData(tenantId, locale),
    ]);
    if (!template) return { ok: false, error: 'not_found' };
    const area = areas.find(({ id }) => id === areaId);
    if (!area) return { ok: false, error: 'invalid_area' };

    const wanted = new Set(sectionIds ?? []);
    const sections = template.sections.filter(
      (section) =>
        section.sources.length > 0 &&
        (wanted.size === 0 || wanted.has(section.id)),
    );
    if (sections.length === 0) return { ok: false, error: 'not_found' };

    const body = {
      region: area.id,
      removeDuplicates: template.removeDuplicates,
      sections: sections.map((section) => ({
        id: section.id,
        heading: section.heading,
        description: section.description || undefined,
        maxResources: section.maxResources,
        sources: section.sources,
      })),
    };

    const preview = await withCache(
      `guide_content:${tenantId}:${locale}:${stableHash(body)}`,
      async () => {
        const response =
          await printableGuidesPublicApiClient.printableGuidePublicControllerPreview(
            { locale, tenant_id: tenantId },
            body,
            {
              headers: await getApiHeaders(tenantId, locale),
              cache: 'no-store',
            },
          );
        return response.data;
      },
      { redis: true, memory: false, ttl: GUIDE_CONTENT_TTL },
    );
    if (!preview) return { ok: false, error: 'failed' };

    return {
      ok: true,
      guide: {
        name: template.name,
        area,
        sections: preview.sections,
        generatedAt: preview.generatedAt,
      },
    };
  } catch (error) {
    log.error({ err: error, templateId, areaId }, 'Making a guide failed');
    return { ok: false, error: 'failed' };
  }
}
