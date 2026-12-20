import type {
  GuidesData,
  GuideTemplateForPreview,
} from '@/app/(app)/features/guides/lib/types';

import { cmsRequest } from './client';
import { isCmsRemote } from './config';

/**
 * Printable guides from the CMS (docs/guides.md). In-process when this
 * build runs Payload, else over the CMS internal API.
 */

/** The tenant's published guides and choosable areas, in `locale`. */
export async function getGuides(
  tenantId: string,
  locale: string,
): Promise<GuidesData> {
  // Dropped from the public app's build (see ./tenants.ts).
  if (process.env.NORSE_BUILD !== 'app') {
    if (!isCmsRemote()) {
      const service = await import('@/payload/services/guides');
      return service.getGuides(tenantId, locale);
    }
  }
  return cmsRequest<GuidesData>('guides/list', {
    query: { tenantId, locale },
  });
}

/** A published guide's searches, or null when there is none. */
export async function getGuideTemplateForPreview(
  tenantId: string,
  templateId: number,
  locale: string,
): Promise<GuideTemplateForPreview | null> {
  if (process.env.NORSE_BUILD !== 'app') {
    if (!isCmsRemote()) {
      const service = await import('@/payload/services/guides');
      return service.getGuideTemplateForPreview(tenantId, templateId, locale);
    }
  }
  return cmsRequest<GuideTemplateForPreview | null>('guides/template', {
    query: { tenantId, templateId: String(templateId), locale },
  });
}
