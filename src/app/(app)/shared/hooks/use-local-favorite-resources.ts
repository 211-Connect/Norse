import { useEffect, useMemo, useState } from 'react';

import { loadResources } from '@/app/(app)/shared/serverActions/resources/loadResources';
import { MAX_RESOURCE_IDS } from '@/lib/public-endpoint/ids';
import type { ListResource } from '@/app/(app)/shared/utils/listResource';

import { useLocalFavorites } from './use-local-favorites';

type UseLocalFavoriteResourcesOptions = {
  locale: string;
  tenantId: string;
};

export function useLocalFavoriteResources({
  locale,
  tenantId,
}: UseLocalFavoriteResourcesOptions) {
  const { localFavoriteIds, isLocalFavorite, hydrated } = useLocalFavorites();
  const [resources, setResources] = useState<ListResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  // Fetch resources whenever the stored IDs change
  useEffect(() => {
    // Wait for hydration to avoid fetching with empty array
    if (!hydrated) return;

    let cancelled = false;

    async function load() {
      setLoading(true);
      // Cap IDs to prevent unbounded API work
      const cappedIds = localFavoriteIds.slice(0, MAX_RESOURCE_IDS);
      // Null when refused, e.g. over the request limit.
      const fetched = await loadResources(cappedIds, locale, tenantId).catch(
        () => null,
      );
      if (!cancelled) {
        // Keep what is on screen: a failed reload must not look like an empty list.
        if (fetched) setResources(fetched);
        setFailed(!fetched);
        setLoading(false);
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, [hydrated, localFavoriteIds.join(','), locale, tenantId]);

  // Filter to only include resources that are still in local favorites
  const localFavoriteResources = useMemo(
    () => resources.filter((resource) => isLocalFavorite(resource.id)),
    [resources, isLocalFavorite],
  );

  return {
    resources: localFavoriteResources,
    allResources: resources,
    loading,
    failed,
    setResources,
  };
}
