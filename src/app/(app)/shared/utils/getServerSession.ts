import { getServerSession } from 'next-auth';
import { headers } from 'next/headers';
import { cache } from 'react';

import { createAuthOptions } from '@/auth';
import { getTenantByHost } from '@/lib/cms/tenants';
import { getKeycloakIssuer } from '@/utils/getKeycloakIssuer';
import { normalizeAllowedEmailDomains } from '@/utils/normalizeAllowedEmailDomains';

import { withOptionalCustomBasePath } from '../lib/utils';
import { parseHost } from './parseHost';

async function getSessionHost(): Promise<string> {
  const headerList = await headers();
  return (
    process.env.CUSTOM_AUTH_HOST ||
    headerList.get('x-forwarded-host') ||
    headerList.get('host') ||
    'localhost'
  );
}

/** The tenant whose sign-in `getSession` reads. */
async function getSessionTenant() {
  return getTenantByHost(parseHost(await getSessionHost()));
}

async function getSessionOrigin() {
  const headerList = await headers();
  const host = await getSessionHost();
  const protocol =
    process.env.CUSTOM_AUTH_PROTOCOL ||
    headerList.get('x-forwarded-proto') ||
    'https';

  const tenant = await getSessionTenant();
  const baseUrl = withOptionalCustomBasePath(`${protocol}://${host}`);

  const authOptions = createAuthOptions({
    baseUrl,
    keycloak: {
      clientSecret: tenant?.auth.keycloakSecret ?? undefined,
      issuer: getKeycloakIssuer(tenant?.auth?.realmId ?? ''),
    },
    requiresLogin: tenant?.auth?.requiresLogin ?? false,
    allowedEmailDomains: normalizeAllowedEmailDomains(
      tenant?.auth?.allowedEmailDomains,
    ),
    secret: tenant?.auth.nextAuthSecret ?? undefined,
  });

  return getServerSession(authOptions);
}

const getSession = cache(getSessionOrigin);

export { getSession, getSessionTenant };
