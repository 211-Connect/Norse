import { useQuery } from '@tanstack/react-query';

import { withOptionalCustomBasePath } from '@/app/(app)/shared/lib/utils';
import { type RegionArea } from '@/app/(app)/shared/services/region-area-service';
import { areaDistance, isRegionId } from '@/types/areaSearch';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The outline of the area a search is filtered to, and with a radius the
 * outline grown by it, for the map. `area` is null without a Region, while
 * loading and when it fails; `isError` says it failed, so the map frames the
 * results instead of waiting for it.
 */
export function useRegionArea(
  regionId: string | null | undefined,
  locale: string,
  distance?: string | null,
) {
  const enabled = isRegionId(regionId);
  const miles = areaDistance(distance);
  const { data, isError, isLoading } = useQuery<RegionArea>({
    queryKey: ['region-area', regionId, miles ?? 0],
    // Keep the outline drawn while a new radius loads.
    placeholderData: (previous?: RegionArea) =>
      previous?.id === regionId ? previous : undefined,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({
        id: regionId!,
        locale,
        ...(miles && { distance: String(miles) }),
      });
      const response = await fetch(
        withOptionalCustomBasePath(`/api/region-area?${params}`),
        { signal },
      );

      if (!response.ok) {
        throw new Error(`Region area failed with ${response.status}`);
      }

      return (await response.json()) as RegionArea;
    },
    enabled,
    staleTime: ONE_DAY_MS,
    retry: 1,
    refetchOnWindowFocus: false,
  });

  return {
    area: enabled ? (data ?? null) : null,
    isError: enabled && isError && !data,
    isLoading,
  };
}
