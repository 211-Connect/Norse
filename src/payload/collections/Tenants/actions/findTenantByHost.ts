/**
 * Server-only: returns the full tenant document, credentials included. Not
 * a `'use server'` module on purpose (see `findTenantById`).
 */
import { getPayloadSingleton } from '@/payload/getPayloadSingleton';
import { Tenant } from '@/payload/payload-types';
import { ONE_HOUR, withCache } from '@/utilities/withCache';

export async function findTenantByHost(host: string): Promise<Tenant | null> {
  return await withCache(
    `tenant:${host}`,
    async () => {
      const payload = await getPayloadSingleton();

      const {
        docs: [tenant],
      } = await payload.find({
        collection: 'tenants',
        where: {
          'trustedDomains.domain': {
            equals: host,
          },
        },
        limit: 1,
        pagination: false,
      });

      return tenant || null;
    },
    { redis: true, memory: true, ttl: ONE_HOUR },
  );
}
