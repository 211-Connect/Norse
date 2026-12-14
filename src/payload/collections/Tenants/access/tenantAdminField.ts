import type { FieldAccess } from 'payload';

import type { Tenant } from '@/payload/payload-types';
import { getUserTenantIDs } from '@/payload/utilities/getUserTenantIDs';

import { isSuperAdmin, isSupport } from '../../Users/access/roles';

/**
 * A Site field only super-admins, support and the tenant admins of that
 * Site may read and change (tenant editors may not).
 */
export const tenantAdminOfThisSiteFieldAccess: FieldAccess<Tenant> = ({
  req,
  id,
  doc,
}) => {
  const { user } = req;
  if (!user) return false;
  if (isSuperAdmin(user) || isSupport(user)) return true;

  const siteId = doc?.id ?? id;
  if (siteId === undefined || siteId === null) return false;
  return getUserTenantIDs(user, 'tenant-admin').includes(String(siteId));
};
