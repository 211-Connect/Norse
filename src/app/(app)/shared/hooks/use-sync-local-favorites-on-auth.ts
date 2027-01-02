'use client';

import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { createLogger } from '@/lib/logger';

import { syncLocalFavoriteList } from '../serverActions/favorites/syncLocalFavoriteList';
import { useAppConfig } from './use-app-config';
import { readLocalFavoriteIds, useLocalFavorites } from './use-local-favorites';

const log = createLogger('useSyncLocalFavoritesOnAuth');
const SYNC_LOCK = 'local-favorites-sync';

function normalizeLocalFavoriteIds(ids: string[]): string[] {
  return Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
}

function isFavoritesPagePath(pathname: string): boolean {
  return /\/favorites\/?$/.test(pathname);
}

export function useSyncLocalFavoritesOnAuth() {
  const router = useRouter();
  const session = useSession();
  const appConfig = useAppConfig();
  const { t } = useTranslation('common');
  const { localFavoriteIds, removeLocalFavorite } = useLocalFavorites();

  useEffect(() => {
    if (session.status !== 'authenticated' || localFavoriteIds.length === 0) {
      return;
    }

    const sendStored = async () => {
      const stored = readLocalFavoriteIds();
      const ids = normalizeLocalFavoriteIds(stored);
      if (ids.length === 0) {
        return;
      }

      try {
        const result = await syncLocalFavoriteList(ids, appConfig.tenantId);

        if (result === 'failed') {
          return;
        }

        if (result === 'created') {
          toast.success(t('favorites.list_created'), {
            description: t('favorites.list_created_message'),
          });
        }

        stored.forEach(removeLocalFavorite);

        if (isFavoritesPagePath(window.location.pathname)) {
          router.refresh();
        }
      } catch (error) {
        log.error(
          { error },
          'Failed to sync local favorites on authentication',
        );
        // keep local favorites for a future retry
      }
    };

    if (navigator.locks) {
      void navigator.locks.request(SYNC_LOCK, sendStored);
    } else {
      void sendStored();
    }
  }, [
    appConfig.tenantId,
    localFavoriteIds,
    removeLocalFavorite,
    router,
    session.status,
    t,
  ]);
}
