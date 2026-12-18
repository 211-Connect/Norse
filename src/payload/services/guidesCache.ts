import { cacheService } from '@/cacheService';
import { createLogger } from '@/lib/logger';
import { clearMemoryCache } from '@/utilities/withCache';

const log = createLogger('guides-cache');

/**
 * Drops the tenant's cached guide list and guide searches (docs/guides.md,
 * "Caching"), after a guide template or the Resource Directory changes. Made
 * guides are keyed by their searches, so they need no clearing.
 */
export async function clearGuidesCache(tenantId: string): Promise<void> {
  try {
    await cacheService.delPattern(`guides:${tenantId}:*`);
    await cacheService.delPattern(`guide_template:${tenantId}:*`);
  } catch (error) {
    log.error({ err: error, tenantId }, 'Error clearing the guides cache');
  }
  clearMemoryCache();
}
