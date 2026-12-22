import { cookies, headers } from 'next/headers';

import { SESSION_ID } from '@/app/(app)/shared/lib/constants';
import {
  getSession,
  getSessionTenant,
} from '@/app/(app)/shared/utils/getServerSession';
import { parseHost } from '@/app/(app)/shared/utils/parseHost';
import { cacheService } from '@/cacheService';
import { resolveArcjetClientIp } from '@/lib/arcjet';
import {
  isE2eBypassed,
  isRouteDenied,
  protectAction,
  type ProtectActionInput,
} from '@/lib/arcjet-page';
import { getTenantByHost } from '@/lib/cms/tenants';
import type { Tenant } from '@/payload/payload-types';

import {
  createEndpointCheck,
  type EndpointCheckInput,
  type EndpointCheckResult,
  REFUSAL_STATUS,
} from './check';
import {
  createEndpointLimiter,
  ENDPOINT_LIMITS,
  type EndpointLimitName,
  type LimitSubjects,
} from './limits';
import { tenantHosts } from './share-links';

/**
 * Guard for everything on the public site a browser can call directly:
 * server actions and `/api` routes. Server-only. See
 * docs/public-endpoint-protection.md.
 */

/** The tenant of the request's `host` header, the one the pages use. */
async function requestTenant(): Promise<Tenant | null> {
  const host = parseHost((await headers()).get('host') ?? '');
  if (!host) return null;
  return getTenantByHost(host).catch(() => null);
}

/**
 * Signed in to this tenant. The session is read for the auth host, which a
 * client can name (`x-forwarded-host`), so a sign-in to another tenant must
 * not open this one.
 */
async function hasSession(tenant: Tenant): Promise<boolean> {
  try {
    const sessionTenant = await getSessionTenant();
    if (String(sessionTenant?.id) !== String(tenant.id)) return false;
    return Boolean((await getSession())?.user);
  } catch {
    return false;
  }
}

async function limitSubjects(tenantId: string): Promise<LimitSubjects> {
  const [headerList, cookieList] = await Promise.all([headers(), cookies()]);
  const visitor = cookieList.get(SESSION_ID)?.value;
  // Empty for MBOA visitors on the State network, who share the proxy's
  // address (docs/bot-protection.md): their session is what is counted.
  const ip = resolveArcjetClientIp({ headers: headerList });
  return {
    visitor,
    ip: ip || (visitor ? undefined : 'none'),
    tenant: tenantId,
  };
}

const withinLimit = createEndpointLimiter({
  increment: (key, ttl) => cacheService.incrementInWindow(key, ttl),
});

/**
 * Counts one request against `name`; false when it is over the limit. Called
 * by the guard, or later by an endpoint that only counts uncached lookups.
 */
export async function consumeEndpointLimit(
  name: EndpointLimitName,
  tenantId: string,
  recipient?: string,
): Promise<boolean> {
  // The e2e suite runs from one address. Texts are never exempt.
  if (name !== 'sms' && (await isE2eBypassed())) return true;
  return withinLimit(name, ENDPOINT_LIMITS[name], {
    ...(await limitSubjects(tenantId)),
    recipient,
  });
}

const checkEndpoint = createEndpointCheck<Tenant>({
  getTenant: requestTenant,
  hasSession,
  withinLimit: consumeEndpointLimit,
});

type GuardInput = Omit<EndpointCheckInput, 'isBotDenied'>;

/** First call of every public server action. `arcjet`: also ask Arcjet. */
export function guardAction({
  arcjet,
  ...input
}: GuardInput & { arcjet?: ProtectActionInput }): Promise<
  EndpointCheckResult<Tenant>
> {
  return checkEndpoint({
    ...input,
    isBotDenied: arcjet && (async () => (await protectAction(arcjet)).denied),
  });
}

/**
 * First call of a public `/api` route: the tenant, or the response to send.
 * `arcjetPath`: also ask Arcjet, for this path (never the query string).
 */
export async function guardRoute({
  arcjetPath,
  method = 'GET',
  ...input
}: GuardInput & { arcjetPath?: string; method?: 'GET' | 'POST' }): Promise<
  { tenantId: string; tenant: Tenant } | Response
> {
  const result = await checkEndpoint({
    ...input,
    isBotDenied:
      arcjetPath === undefined
        ? undefined
        : () => isRouteDenied(arcjetPath, method),
  });
  if (result.ok) return { tenantId: result.tenantId, tenant: result.tenant };

  const status = REFUSAL_STATUS[result.reason];
  return Response.json(
    { error: status === 429 ? 'Too many requests' : 'Forbidden' },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}

/**
 * Whether a browser sent this from another site. Server Actions are checked
 * by Next.js; `POST` routes check it themselves.
 */
export function isCrossSite(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  return site !== null && site !== 'same-origin';
}

/**
 * The hosts the current tenant's links may point to. Never
 * `x-forwarded-host`: a client can set it.
 */
export async function requestTenantHosts(
  tenant: Tenant | null,
): Promise<Set<string>> {
  return tenantHosts(tenant, [
    (await headers()).get('host'),
    process.env.CUSTOM_AUTH_HOST,
  ]);
}
