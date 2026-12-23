import {
  type PrintPreview,
  toPrintPreview,
} from '@/app/(app)/shared/utils/listResource';
import type {
  GuideArea,
  GuideTemplateForPreview,
} from '@/app/(app)/features/guides/lib/types';
import { getApiHeaders, printableGuidesPublicApiClient } from '@/lib/api';
import type {
  GuidePreviewRequestDto,
  GuidePreviewResponseDto,
} from '@/lib/api/generated/data-contracts';
import {
  ONE_HOUR,
  type Seconds,
  stableHash,
  withCache,
} from '@/utilities/withCache';

/** A guide a visitor makes stays cached this long; resources change slowly. */
export const GUIDE_CONTENT_TTL: Seconds = 6 * ONE_HOUR;

/**
 * What Norse-API is asked for one guide in one area: the template's
 * sections with sources, only `sectionIds` when given ("Customize"; empty or
 * absent means all). Null when no section is left.
 */
export function guidePreviewBody(
  template: GuideTemplateForPreview,
  area: GuideArea,
  sectionIds?: string[],
): GuidePreviewRequestDto | null {
  const wanted = new Set(sectionIds ?? []);
  const sections = template.sections.filter(
    (section) =>
      section.sources.length > 0 &&
      (wanted.size === 0 || wanted.has(section.id)),
  );
  if (sections.length === 0) return null;
  return {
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
}

/** A guide with only what its PDF and page show of each resource. */
export type MadeGuidePreview = PrintPreview<GuidePreviewResponseDto>;

/**
 * A guide's sections and resources from Norse-API, cached in Redis by its
 * searches, area and locale (`guide_content`) when a visitor makes it.
 * `store: false` (the ready-made check) reads a visitor's cached guide but
 * never writes one; with `refresh` it skips the read too.
 */
export async function resolveGuide(
  tenantId: string,
  locale: string,
  body: GuidePreviewRequestDto,
  { ttl = GUIDE_CONTENT_TTL, refresh = false, store = true } = {},
): Promise<MadeGuidePreview | null> {
  if (!tenantId) throw new Error('resolveGuide: tenant id is required');
  return withCache(
    `guide_content:v2:${tenantId}:${locale}:${stableHash(body)}`,
    async () => {
      const response =
        await printableGuidesPublicApiClient.printableGuidePublicControllerPreview(
          { locale, tenant_id: tenantId, view: 'list' },
          body,
          {
            headers: await getApiHeaders(tenantId, locale),
            cache: 'no-store',
          },
        );
      return toPrintPreview(response.data);
    },
    { redis: true, redisWrite: store, memory: false, ttl, refresh },
  );
}

/** Places in a made guide, over all its sections. */
export const guidePlaces = (guide: Pick<MadeGuidePreview, 'sections'>) =>
  guide.sections.reduce((sum, section) => sum + section.resources.length, 0);
