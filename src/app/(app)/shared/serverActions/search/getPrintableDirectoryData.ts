'use server';

import { getResources } from '@/app/(app)/shared/services/resource-service';
import { resourcesToPrintableDirectory } from '@/app/(app)/shared/utils/printable-directory-transformers';
import { guardAction } from '@/lib/public-endpoint';
import { acceptedIds, MAX_PRINT_IDS } from '@/lib/public-endpoint/ids';
import { isValidLocale } from '@/payload/i18n/locales';

/**
 * Data for a printable directory of search results. Callable by anyone who
 * has the action ID (it is in the JS bundle), so it is protected like a page
 * (docs/public-endpoint-protection.md): the request host's tenant and login
 * wall, at most `MAX_PRINT_IDS` results, a limit, then Arcjet
 * (`route=print`, see docs/bot-protection.md).
 *
 * Returns `null` when refused; the print dialog shows its friendly "could
 * not load" message. Never throws for a refusal.
 */
export async function getPrintableDirectoryData(
  resourceIds: string[],
  locale: string,
  clientTenantId: string,
  listName: string,
) {
  const ids = acceptedIds(resourceIds, MAX_PRINT_IDS);
  if (!ids || !isValidLocale(locale)) return null;

  const guard = await guardAction({
    endpoint: 'print',
    access: ['search-results'],
    clientTenantId,
    limit: 'print',
    arcjet: {
      route: 'print',
      path: `/${locale}/search`,
      idsRequested: resourceIds.length,
      idsUnique: ids.length,
    },
  });
  if (!guard.ok) return null;

  if (ids.length === 0) {
    return { name: listName, items: [] };
  }

  const resources = await getResources(ids, locale, guard.tenantId);
  return resourcesToPrintableDirectory(resources, locale, listName);
}
