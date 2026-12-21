'use client';

import { useSession } from 'next-auth/react';
import { useMemo } from 'react';

import { useLocalFavorites } from './use-local-favorites';

/** The resources this visitor saved, as their card's heart shows them. */
export function useSavedResourceIds(): ReadonlySet<string> {
  const session = useSession();
  const { localFavoriteIds } = useLocalFavorites();
  const unauthenticated = session.status === 'unauthenticated';

  return useMemo(
    () => new Set(unauthenticated ? localFavoriteIds : []),
    [unauthenticated, localFavoriteIds],
  );
}
