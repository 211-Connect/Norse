import { regionApiClient } from '@/lib/api/clients';
import { type RegionParentDto } from '@/lib/api/generated/data-contracts';
import { getApiHeaders } from '@/lib/api';
import { createLogger } from '@/lib/logger';
import { areaDistance, isRegionId } from '@/types/areaSearch';
import { ONE_DAY, withCache } from '@/utilities/withCache';

import { type ServiceAreaGeoJSON } from '../components/map/map-shared';

const log = createLogger('region-area');

/** The outline of a searched area, drawn on the search map (see docs/area-search.md). */
export type RegionArea = {
  id: string;
  name: string;
  geometry: ServiceAreaGeoJSON;
  /**
   * With a radius: the miles and the outline grown by them, the shape the
   * search reaches. Norse API builds it; absent for "Area only" or when it
   * could not be built.
   */
  reach?: { miles: number; geometry: ServiceAreaGeoJSON };
  /**
   * The next larger Region (a city's county, a county's or ZIP's state), for
   * "Search all of {parent}"; null for a state, absent from an API older
   * than it (docs/area-search.md, "Widening the area").
   */
  parent?: RegionParentDto | null;
};

async function getRegionAreaOrigin(
  id: string,
  tenantId: string,
  miles: number | undefined,
): Promise<RegionArea | null> {
  const response = await regionApiClient.regionPublicControllerGet(
    { id, ...(miles && { distance: miles }) },
    { headers: await getApiHeaders(tenantId) },
  );
  const region = response.data;
  if (!region?.geometry) return null;

  return {
    id: region.id,
    // Counties and ZIPs name their state; a city alone could be anywhere.
    name:
      region.type === 'place' ? `${region.name}, ${region.state}` : region.name,
    geometry: region.geometry as ServiceAreaGeoJSON,
    ...(region.parent !== undefined && { parent: region.parent }),
    ...(miles &&
      region.reach_geometry && {
        reach: {
          miles,
          geometry: region.reach_geometry as ServiceAreaGeoJSON,
        },
      }),
  };
}

/**
 * A Region's outline, and with `distance` the outline grown by that many
 * miles, or null when the id is invalid or the Norse API fails. Boundaries are
 * the same for every tenant and change only on a reseed, so the cache key has
 * no tenant and the entry lives a day; with miles, only an answer that has
 * the grown shape is cached. Not a Server Action: only
 * `/api/region-area` calls it, with the tenant of the host.
 */
export async function getRegionArea(
  id: string,
  tenantId: string,
  distance?: string | number | null,
): Promise<RegionArea | null> {
  if (!isRegionId(id)) return null;
  const miles = areaDistance(distance);

  return withCache(
    // v2: with `parent`. Entries cached before it would hide the bigger-area
    // link for a day.
    miles ? `region_area:v2:${id}:${miles}` : `region_area:v2:${id}`,
    () => getRegionAreaOrigin(id, tenantId, miles),
    { redis: true, memory: true, ttl: ONE_DAY },
    // With miles, an answer without the grown shape (an API older than the
    // radius, or a shape it could not build) is not kept for a day.
    (area) => !miles || Boolean(area?.reach),
  ).catch((err) => {
    log.error({ err, tenantId, regionId: id }, 'Region area fetch failed');
    return null;
  });
}
