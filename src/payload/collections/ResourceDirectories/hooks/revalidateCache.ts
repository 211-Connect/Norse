import { parseHost } from '@/app/(app)/shared/utils/parseHost';
import { cacheService } from '@/cacheService';
import { createLogger } from '@/lib/logger';
import { ResourceDirectory } from '@/payload/payload-types';
import { clearGuidesCache } from '@/payload/services/guidesCache';
import { queueReadyMadeCheck } from '@/payload/services/guidesReadyMade';
import { CacheKey, clearMemoryCache } from '@/utilities/withCache';

import { findTenantById } from '../../Tenants/actions';

const log = createLogger('revalidateCache');

/** What the ready-made guides check reads from the Resource Directory. */
const guideAreaInputs = (doc: ResourceDirectory | undefined) =>
  JSON.stringify([
    doc?.featureFlags?.enableGuides,
    doc?.guides?.regionSource,
    doc?.guides?.regionSource === 'custom'
      ? doc?.guides?.regions
      : doc?.landingPages?.regions,
  ]);

export async function revalidateCache({
  doc,
  previousDoc,
}: {
  doc: ResourceDirectory;
  previousDoc?: ResourceDirectory;
}): Promise<ResourceDirectory> {
  const tenantId = doc.tenant;

  if (typeof tenantId === 'string') {
    try {
      const tenant = await findTenantById(tenantId, false);

      if (tenant && tenant.trustedDomains) {
        const resourceDirectoryKeys = tenant.trustedDomains.map(
          ({ domain }): CacheKey => {
            const host = parseHost(domain);
            return `resource_directory:${host}:*`;
          },
        );
        const appConfigKeys = tenant.trustedDomains.map(
          ({ domain }): CacheKey => {
            const host = parseHost(domain);
            return `app_config:${host}:*`;
          },
        );
        const cacheKeys = [...resourceDirectoryKeys, ...appConfigKeys];
        for (const key of cacheKeys) {
          await cacheService.delPattern(key);
        }
      }
      await cacheService.delPattern(`search_config:${tenantId}:*`);
      // The guides' areas and on/off flag live on the Resource Directory.
      await clearGuidesCache(tenantId);
      // Guides turned on, or their areas changed: check the ready-made ones.
      if (
        doc.featureFlags?.enableGuides &&
        guideAreaInputs(doc) !== guideAreaInputs(previousDoc)
      ) {
        await queueReadyMadeCheck(tenantId);
      }
    } catch (error) {
      log.error(
        { err: error, tenantId },
        'Error invalidating resource directory cache',
      );
    }
  }

  clearMemoryCache();

  return doc;
}
