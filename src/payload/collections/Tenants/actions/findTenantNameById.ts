'use server';

import { getSignedInPayload } from '@/payload/utilities/getSignedInPayload';

/**
 * The tenant's name, for the admin headers. A Server Action, so callable by
 * any client: it returns `null` unless a Payload user is signed in, reads
 * with that user's access rules, and returns the name only.
 */
export async function findTenantNameById(
  tenantId: string,
): Promise<string | null> {
  const signedIn = await getSignedInPayload();
  if (!signedIn) return null;
  const { payload, user } = signedIn;

  try {
    const tenant = await payload.findByID({
      collection: 'tenants',
      id: tenantId,
      depth: 0,
      select: { name: true },
      overrideAccess: false,
      user,
    });
    return tenant?.name ?? null;
  } catch {
    return null;
  }
}
