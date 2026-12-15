import type { User } from '@/payload/payload-types';

/**
 * Whether a CMS user may open a gated (dev) site of `tenantId`: a member of
 * that tenant, or a super-admin or support user (every tenant).
 */
export function mayOpenDevSite(
  user: Pick<User, 'roles' | 'tenants'>,
  tenantId: string,
): boolean {
  if (user.roles?.some((role) => role === 'super-admin' || role === 'support'))
    return true;

  return (user.tenants ?? []).some(({ tenant }) => {
    const id = typeof tenant === 'object' && tenant ? tenant.id : tenant;
    return String(id) === String(tenantId);
  });
}

/** The part of a Site (`Tenant`) the visitor check reads. */
export interface DevSiteVisitors {
  devSiteAccess?: {
    visitors?: { email?: string | null }[] | null;
  } | null;
}

/**
 * Whether `email` (normalized) is on the Site's "Dev site visitors" list:
 * people without a CMS account whom the tenant admins let in.
 */
export function isDevSiteVisitor(
  site: DevSiteVisitors | null | undefined,
  email: string,
): boolean {
  return (site?.devSiteAccess?.visitors ?? []).some(
    (visitor) => normalizeEmail(visitor.email) === email,
  );
}

/** Lower-cased, trimmed address, or null when it does not look like one. */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}
