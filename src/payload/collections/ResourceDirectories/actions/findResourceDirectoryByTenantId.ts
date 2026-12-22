/**
 * Server-only: returns the full settings document with its tenant populated,
 * credentials included. Not a `'use server'` module on purpose: anything
 * exported from one of those becomes a publicly callable action. Client
 * components use `findSearchEngineByTenantId` instead.
 */
import { TypedLocale } from 'payload';

import { getPayloadSingleton } from '@/payload/getPayloadSingleton';
import { defaultLocale } from '@/payload/i18n/locales';
import { ResourceDirectory } from '@/payload/payload-types';

export async function findResourceDirectoryByTenantId(
  tenantId: string,
  locale: TypedLocale = defaultLocale,
): Promise<ResourceDirectory | null> {
  const payload = await getPayloadSingleton();
  const {
    docs: [resourceDirectory],
  } = await payload.find({
    collection: 'resource-directories',
    locale,
    where: { tenant: { equals: tenantId } },
    limit: 1,
    pagination: false,
  });

  return resourceDirectory || null;
}
