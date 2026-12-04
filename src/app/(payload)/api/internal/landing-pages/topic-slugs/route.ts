import { internalRoute, requireParam } from '@/lib/cms/internal-route';
import { listLandingTopicSlugs } from '@/payload/services/landingPages';

/** GET ?tenantId= → locale → every topic slug the tenant's addresses had → topic id. */
export const GET = internalRoute(async (request) => {
  const tenantId = requireParam(request, 'tenantId');
  if (tenantId instanceof Response) return tenantId;

  return listLandingTopicSlugs(tenantId);
});
