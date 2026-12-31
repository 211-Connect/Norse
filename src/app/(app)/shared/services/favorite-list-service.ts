// Server-only. Not a `'use server'` module, which would make every export a public endpoint
// (docs/public-endpoint-protection.md). Client components call `serverActions/favorites/getFavoriteList`.
import { createLogger } from '@/lib/logger';
import { favoriteListApiClient, getApiHeaders } from '@/lib/api';
import type { FavoriteListDetailResponseDto } from '@/lib/api/generated/data-contracts';

import { type ListFavorite, toListFavorite } from '../utils/listResource';
import { getApiErrorStatus } from '../utils/printableDirectoryServerAccess';

const log = createLogger('favorite-list-service');

export type FavoriteListDetail = Omit<
  FavoriteListDetailResponseDto,
  'favorites'
> & { favorites: ListFavorite[] };

export type FetchFavoriteListResult =
  | { ok: true; data: FavoriteListDetail }
  | { ok: false; status: number | undefined };

/**
 * Fetches a favorite list and reports why it failed instead of throwing.
 * The generated API client throws the failed `Response` for any non-2xx, so
 * without this a private (401/403) or missing (404) list would surface as a
 * generic 500 "servers are busy" page.
 *
 * Both callers send the list to the browser, so its favorites are cut down to
 * what a list shows (`toListFavorite`).
 */
export async function fetchFavoriteList(
  id: string,
  locale: string,
  tenantId: string,
): Promise<FetchFavoriteListResult> {
  try {
    const response = await favoriteListApiClient.favoriteListControllerFindOne(
      { id, locale, tenant_id: tenantId, view: 'list' },
      {
        headers: await getApiHeaders(tenantId, locale, true),
      },
    );

    if (!response.data) {
      log.error(
        { id, tenantId, status: response.status },
        'Favorite list response had no data',
      );
      return { ok: false, status: response.status };
    }

    return {
      ok: true,
      data: {
        ...response.data,
        favorites: (response.data.favorites ?? []).map(toListFavorite),
      },
    };
  } catch (error) {
    const status = getApiErrorStatus(error);
    const logPayload = { id, tenantId, status };

    if (status === 401 || status === 403 || status === 404) {
      log.info(logPayload, 'Favorite list is private or does not exist');
    } else {
      log.error({ ...logPayload, err: error }, 'Failed to fetch favorite list');
    }

    return { ok: false, status };
  }
}
