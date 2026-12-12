import type { Endpoint } from 'payload';

import { createLogger } from '@/lib/logger';
import { queueResourceSitemapRefresh } from '@/payload/services/resourceSitemap';

import { isSuperAdmin, isSupport } from '../collections/Users/access/roles';

const log = createLogger('resource-sitemap-endpoint');

/**
 * POST `/api/resource-sitemap/refresh` { tenantId } → queues a refresh of
 * that tenant's resource sitemap (docs/resource-sitemap.md), e.g. after an
 * import, instead of waiting for the night. Super admins and support only;
 * one at a time per tenant.
 */
export const refreshResourceSitemapEndpoint: Endpoint = {
  path: '/resource-sitemap/refresh',
  method: 'post',
  handler: async (req) => {
    if (!req.user) {
      return Response.json({ message: 'Unauthorized' }, { status: 401 });
    }
    if (!isSuperAdmin(req.user) && !isSupport(req.user)) {
      return Response.json({ message: 'Forbidden' }, { status: 403 });
    }
    const body = (await req.json?.().catch(() => null)) as {
      tenantId?: unknown;
    } | null;
    const tenantId = body?.tenantId;
    if (typeof tenantId !== 'string' || !tenantId) {
      return Response.json(
        { message: 'tenantId is required' },
        { status: 400 },
      );
    }
    const tenant = await req.payload
      .findByID({ collection: 'tenants', id: tenantId, depth: 0 })
      .catch(() => null);
    if (!tenant) {
      return Response.json({ message: 'Tenant not found' }, { status: 404 });
    }
    try {
      return Response.json({
        status: await queueResourceSitemapRefresh(tenantId),
      });
    } catch (error) {
      log.error({ err: error, tenantId }, 'Resource sitemap queue failed');
      return Response.json({ message: 'Queue failed' }, { status: 500 });
    }
  },
};
