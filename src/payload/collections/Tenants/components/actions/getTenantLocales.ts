'use server';

import { getSignedInPayload } from '@/payload/utilities/getSignedInPayload';

/**
 * The tenant's enabled locales, for the Translate button. A Server Action,
 * so callable by any client: empty without a signed-in Payload user, and
 * read with that user's access rules.
 */
export async function getTenantLocales(tenantId: string): Promise<string[]> {
  const signedIn = await getSignedInPayload();
  if (!signedIn) return [];
  const { payload, user } = signedIn;

  const tenant = await payload.findByID({
    collection: 'tenants',
    id: tenantId,
    depth: 0,
    select: { enabledLocales: true },
    overrideAccess: false,
    // `null` instead of an error for a document this user may not read.
    disableErrors: true,
    user,
  });

  return tenant?.enabledLocales ?? [];
}
