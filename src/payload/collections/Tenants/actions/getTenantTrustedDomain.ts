'use server';

import { getSignedInPayload } from '@/payload/utilities/getSignedInPayload';

/**
 * The tenant's first domain, for the "See Live Webpage" button. A Server
 * Action, so callable by any client: `null` without a signed-in Payload
 * user, and read with that user's access rules.
 */
export async function getTenantTrustedDomain(
  tenantId: string,
): Promise<string | null> {
  if (!tenantId) return null;

  const signedIn = await getSignedInPayload();
  if (!signedIn) return null;
  const { payload, user } = signedIn;

  const tenant = await payload.findByID({
    collection: 'tenants',
    id: tenantId,
    depth: 0,
    select: { trustedDomains: true },
    overrideAccess: false,
    // `null` instead of an error for a document this user may not read.
    disableErrors: true,
    user,
  });

  return tenant?.trustedDomains?.[0]?.domain || null;
}
