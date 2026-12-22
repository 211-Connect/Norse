import type { PublicPageCategory } from '@/app/(app)/shared/utils/publicPageCategory';

import type { EndpointLimitName } from './limits';

/** The parts of a tenant document the checks read. */
export interface EndpointTenant {
  id: string | number;
  auth?: {
    requiresLogin?: boolean | null;
    publicPages?: PublicPageCategory[] | null;
  } | null;
}

export type EndpointAccess =
  readonly PublicPageCategory[] | 'any-public-page' | 'everyone';

export interface EndpointCheckInput {
  /**
   * On a tenant that requires sign-in, the public pages whose visitors may
   * call this signed out. `any-public-page`: whatever page is public, for
   * the search box and the Share button, which are on all of them.
   * `everyone`: no sign-in needed even with no public page.
   */
  access: EndpointAccess;
  /** The tenant the client named, when it names one: must be the host's. */
  clientTenantId?: unknown;
  limit?: EndpointLimitName;
  /** Asks Arcjet; true when the request is denied. Runs last: it is billed. */
  isBotDenied?: () => Promise<boolean>;
}

export type EndpointRefusal = 'tenant' | 'login' | 'limit' | 'bot';

export type EndpointCheckResult<T extends EndpointTenant> =
  | { ok: true; tenantId: string; tenant: T }
  | { ok: false; reason: EndpointRefusal };

export interface EndpointCheckDeps<T extends EndpointTenant> {
  /** The tenant of the request's host. */
  getTenant: () => Promise<T | null>;
  /** Whether the visitor is signed in to this tenant. */
  hasSession: (tenant: T) => Promise<boolean>;
  withinLimit: (name: EndpointLimitName, tenantId: string) => Promise<boolean>;
}

/** Whether `tenant` lets signed-out visitors use this endpoint. */
export function allowsSignedOut(
  tenant: EndpointTenant,
  access: EndpointAccess,
): boolean {
  if (access === 'everyone' || !tenant.auth?.requiresLogin) return true;
  const publicPages = tenant.auth.publicPages ?? [];
  return access === 'any-public-page'
    ? publicPages.length > 0
    : access.some((category) => publicPages.includes(category));
}

/**
 * The checks every public endpoint shares, cheapest first: the tenant of the
 * host, the tenant's login wall (the proxy does not run on `/api`, and lets
 * auth and share pages through), the request limit, then Arcjet. Nothing is
 * fetched for a refused request.
 */
export function createEndpointCheck<T extends EndpointTenant>(
  deps: EndpointCheckDeps<T>,
) {
  return async function checkEndpoint(
    input: EndpointCheckInput,
  ): Promise<EndpointCheckResult<T>> {
    const tenant = await deps.getTenant();
    if (!tenant) return { ok: false, reason: 'tenant' };
    const tenantId = String(tenant.id);

    if (
      input.clientTenantId !== undefined &&
      input.clientTenantId !== tenantId
    ) {
      return { ok: false, reason: 'tenant' };
    }
    if (
      !allowsSignedOut(tenant, input.access) &&
      !(await deps.hasSession(tenant))
    ) {
      return { ok: false, reason: 'login' };
    }
    if (input.limit && !(await deps.withinLimit(input.limit, tenantId))) {
      return { ok: false, reason: 'limit' };
    }
    if (await input.isBotDenied?.()) return { ok: false, reason: 'bot' };

    return { ok: true, tenantId, tenant };
  };
}

export const REFUSAL_STATUS: Record<EndpointRefusal, number> = {
  tenant: 403,
  login: 401,
  limit: 429,
  bot: 403,
};
