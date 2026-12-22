'use server';

import { getSignedInPayload } from '@/payload/utilities/getSignedInPayload';

/**
 * The tenant's search engine, for the hybrid search settings header. A
 * Server Action, so callable by any client: it returns `null` unless a
 * Payload user is signed in, reads with that user's access rules, and
 * returns the one value only.
 */
export async function findSearchEngineByTenantId(
  tenantId: string,
): Promise<string | null> {
  const signedIn = await getSignedInPayload();
  if (!signedIn || typeof tenantId !== 'string') return null;
  const { payload, user } = signedIn;

  const {
    docs: [resourceDirectory],
  } = await payload.find({
    collection: 'resource-directories',
    where: { tenant: { equals: tenantId } },
    select: { search: { searchSettings: { searchEngine: true } } },
    depth: 0,
    limit: 1,
    pagination: false,
    overrideAccess: false,
    user,
  });

  return resourceDirectory?.search?.searchSettings?.searchEngine ?? null;
}
