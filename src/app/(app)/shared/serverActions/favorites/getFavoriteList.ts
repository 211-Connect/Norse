'use server';

import type { FavoriteListControllerFindOneData } from '@/lib/api/generated/data-contracts';
import { guardAction } from '@/lib/public-endpoint';
import { isValidLocale } from '@/payload/i18n/locales';

import { fetchFavoriteList } from '../../services/favorite-list-service';

const MAX_ID_LENGTH = 100;

/**
 * A favorite list with its resources in another language, to print it. A
 * public endpoint (docs/public-endpoint-protection.md); Norse-API decides who
 * may read a private list. Null when refused or not found.
 */
export async function getFavoriteList(
  id: string,
  locale: string,
  clientTenantId: string,
): Promise<FavoriteListControllerFindOneData | null> {
  if (typeof id !== 'string' || !id || id.length > MAX_ID_LENGTH) return null;
  if (!isValidLocale(locale)) return null;

  const guard = await guardAction({
    endpoint: 'favorite_list',
    access: ['favorites-list'],
    clientTenantId,
    limit: 'print',
    arcjet: { route: 'print', path: `/${locale}/favorites` },
  });
  if (!guard.ok) return null;

  const result = await fetchFavoriteList(id, locale, guard.tenantId);
  return result.ok ? result.data : null;
}
