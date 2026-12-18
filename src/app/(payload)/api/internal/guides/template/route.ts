import { TypedLocale } from 'payload';

import { internalRoute, requireParam } from '@/lib/cms/internal-route';
import { locales } from '@/payload/i18n/locales';
import { getGuideTemplateForPreview } from '@/payload/services/guides';

/** GET ?tenantId=&templateId=&locale= → a published guide's searches. */
export const GET = internalRoute(async (request) => {
  const tenantId = requireParam(request, 'tenantId');
  if (tenantId instanceof Response) return tenantId;
  const locale = requireParam(request, 'locale');
  if (locale instanceof Response) return locale;
  if (!locales.includes(locale as TypedLocale)) {
    return Response.json({ error: 'Invalid locale' }, { status: 400 });
  }
  const templateId = Number(requireParam(request, 'templateId'));
  if (!Number.isInteger(templateId) || templateId <= 0) {
    return Response.json({ error: 'Invalid templateId' }, { status: 400 });
  }

  return getGuideTemplateForPreview(tenantId, templateId, locale);
});
