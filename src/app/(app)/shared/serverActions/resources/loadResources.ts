'use server';

import { guardAction } from '@/lib/public-endpoint';
import { acceptedIds, MAX_RESOURCE_IDS } from '@/lib/public-endpoint/ids';
import { isValidLocale } from '@/payload/i18n/locales';
import type { Resource } from '@/types/resource';

import { getResource, getResources } from '../../services/resource-service';
import { type ListResource, toListResource } from '../../utils/listResource';

/**
 * Full resources for client components: public endpoints that serve directory
 * data, so they are guarded like the pages that show it
 * (docs/public-endpoint-protection.md). Server code calls `resource-service`.
 */

/**
 * The visitor's local favorites, without what a list does not show
 * (`toListResource`). Null when refused, so the page can tell that from having
 * none.
 */
export async function loadResources(
  resourceIds: string[],
  locale: string,
  clientTenantId: string,
): Promise<ListResource[] | null> {
  const ids = acceptedIds(resourceIds, MAX_RESOURCE_IDS);
  if (!ids || !isValidLocale(locale)) return null;
  if (ids.length === 0) return [];

  const guard = await guardAction({
    endpoint: 'resources',
    access: ['resource-detail'],
    clientTenantId,
    limit: 'resources',
    arcjet: {
      route: 'resource',
      path: `/${locale}/favorites/local`,
      idsRequested: resourceIds.length,
      idsUnique: ids.length,
    },
  });
  if (!guard.ok) return null;

  const resources = await getResources(ids, locale, guard.tenantId);
  return resources.map(toListResource);
}

/** One resource in another language, to print it. Null when refused. */
export async function loadResourceForPrint(
  resourceId: string,
  locale: string,
  clientTenantId: string,
): Promise<Resource | null> {
  const id = acceptedIds([resourceId], 1)?.[0];
  if (!id || !isValidLocale(locale)) return null;

  const guard = await guardAction({
    endpoint: 'print_resource',
    access: ['resource-detail'],
    clientTenantId,
    limit: 'print',
    arcjet: {
      route: 'print',
      path: `/${locale}/details`,
      idsRequested: 1,
      idsUnique: 1,
    },
  });
  return guard.ok ? getResource(id, locale, guard.tenantId) : null;
}
