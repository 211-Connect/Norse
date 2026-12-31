import { headers } from 'next/headers';

import { getPayloadSingleton } from '@/payload/getPayloadSingleton';

/**
 * Payload and the CMS user who made this request, or `null` when nobody is
 * signed in. Every `'use server'` export under `src/payload` is a public POST
 * endpoint, so each one starts here and passes `user` with
 * `overrideAccess: false` to its query (docs/public-endpoint-protection.md).
 */
export async function getSignedInPayload() {
  const payload = await getPayloadSingleton();
  const { user } = await payload.auth({ headers: await headers() });
  return user ? { payload, user } : null;
}
