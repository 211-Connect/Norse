'use client';

import { useAtomValue } from 'jotai';
import { useMemo } from 'react';

import { favoriteListWithFavoritesAtom } from '@/app/(app)/shared/store/favorites';

import { favoriteToMarker } from '../utils/favorite-result-transformers';
import { FavoriteMapContainerBase } from './favorite-map-container-base';

export function FavoriteMapContainer() {
  const favoriteList = useAtomValue(favoriteListWithFavoritesAtom);

  const markers = useMemo(
    () => favoriteList?.favorites?.map(favoriteToMarker) ?? [],
    [favoriteList.favorites],
  );

  return <FavoriteMapContainerBase markers={markers} />;
}
