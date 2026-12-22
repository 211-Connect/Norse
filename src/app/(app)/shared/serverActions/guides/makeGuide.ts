'use server';

import {
  getGuidesData,
  getGuideTemplate,
} from '@/app/(app)/features/guides/server/guides-data';
import type { GuideArea } from '@/app/(app)/features/guides/lib/types';
import {
  guidePreviewBody,
  resolveGuide,
} from '@/app/(app)/features/guides/server/resolve-guide';
import type { GuidePreviewSectionResponseDto } from '@/lib/api/generated/data-contracts';
import { createLogger } from '@/lib/logger';
import { guardAction } from '@/lib/public-endpoint';
import { isValidLocale } from '@/payload/i18n/locales';

const log = createLogger('make-guide');

export type MadeGuide = {
  name: string;
  description: string;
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
  if (!isValidLocale(locale)) return { ok: false, error: 'failed' };
  const guard = await guardAction({
    endpoint: 'guide',
    // The home page has a guides section.
    access: ['home'],
    limit: 'print',
    arcjet: { route: 'print', path: `/${locale}/guides` },
  });
  if (!guard.ok) return { ok: false, error: 'denied' };
  const { tenantId } = guard;

  try {
    const [template, { areas }] = await Promise.all([
      getGuideTemplate(tenantId, locale, templateId),
      getGuidesData(tenantId, locale),
    ]);
    if (!template) return { ok: false, error: 'not_found' };
    const area = areas.find(({ id }) => id === areaId);
    if (!area) return { ok: false, error: 'invalid_area' };

    const body = guidePreviewBody(template, area, sectionIds);
    if (!body) return { ok: false, error: 'not_found' };

    const preview = await resolveGuide(tenantId, locale, body);
    if (!preview) return { ok: false, error: 'failed' };

    return {
      ok: true,
      guide: {
        name: template.name,
        // Absent in a template cached before the field existed.
        description: template.description ?? '',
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
