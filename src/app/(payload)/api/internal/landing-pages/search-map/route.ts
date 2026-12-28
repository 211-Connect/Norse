import { internalRoute, requireParam } from '@/lib/cms/internal-route';
import { getLandingSearchMap } from '@/payload/services/landingPages';

/** GET ?tenantId=&locale= → the tenant's topics by codes and places by region id. */
export const GET = internalRoute(async (request) => {
  const tenantId = requireParam(request, 'tenantId');
  if (tenantId instanceof Response) return tenantId;
  const locale = requireParam(request, 'locale');
  if (locale instanceof Response) return locale;

  return getLandingSearchMap(tenantId, locale);
});
