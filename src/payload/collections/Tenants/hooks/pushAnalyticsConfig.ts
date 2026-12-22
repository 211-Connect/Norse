import { CollectionAfterChangeHook } from 'payload';

import { apiConfigCacheService } from '@/cacheService';
import { createLogger } from '@/lib/logger';
import { Tenant } from '@/payload/payload-types';

const log = createLogger('pushAnalyticsConfigToCache');

export const pushAnalyticsConfigToCache = async (
  doc: Tenant,
): Promise<Tenant> => {
  const tenantId = doc.id;

  if (typeof tenantId !== 'string') {
    log.warn(
      { tenantId },
      'Invalid tenant ID; skipping analytics config cache update',
    );
    return doc;
  }

  // Fire and forget - don't block the database transaction
  const cacheOperation = async () => {
    try {
      await apiConfigCacheService.set(
        `analytics_config:${tenantId}`,
        JSON.stringify({
          additionalWebsiteIds: doc.analytics?.additionalWebsiteIds,
          umamiWebsiteId: doc.analytics?.umamiWebsiteId,
          apiKey: doc.analytics?.apiKey,
        }),
      );

      log.info({ tenantId }, 'analytics config cache updated');
    } catch (error) {
      log.error(
        { err: error, tenantId },
        'Error pushing analytics config to cache',
      );
    }
  };

  // Execute without awaiting to avoid blocking the transaction
  cacheOperation().catch((err) => {
    log.error(
      { err, tenantId },
      'Unhandled cache error in pushAnalyticsConfigToCache',
    );
  });

  return doc;
};

export const pushAnalyticsConfigToCacheAfterChangeHook: CollectionAfterChangeHook<
  Tenant
> = async ({ doc, req }) => {
  // `doc` has the fields the saving user may read, and not everyone may read
  // `analytics.apiKey`: take the stored value, or their save would empty it.
  const stored = await req.payload.findByID({
    collection: 'tenants',
    id: doc.id,
    depth: 0,
    overrideAccess: true,
    select: { analytics: true },
    req,
  });
  await pushAnalyticsConfigToCache({ ...doc, analytics: stored.analytics });
  return doc;
};
