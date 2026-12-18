import { TypedLocale } from 'payload';

import { internalRoute, requireParam } from '@/lib/cms/internal-route';
import { locales } from '@/payload/i18n/locales';
import { getGuides } from '@/payload/services/guides';

/** GET ?tenantId=&locale= → the tenant's published guides and areas. */
export const GET = internalRoute(async (request) => {
  const tenantId = requireParam(request, 'tenantId');
  if (tenantId instanceof Response) return tenantId;
  const locale = requireParam(request, 'locale');
  if (locale instanceof Response) return locale;
  if (!locales.includes(locale as TypedLocale)) {
    return Response.json({ error: 'Invalid locale' }, { status: 400 });
  }

  return getGuides(tenantId, locale);
});
