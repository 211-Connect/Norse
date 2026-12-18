'use server';

import { geocodeProximity } from '@/app/(app)/shared/lib/geocode-proximity';
import { geocodingApiClient, getApiHeaders } from '@/lib/api';
import { GeocodingControllerForwardGeocodeParams } from '@/lib/api/generated/data-contracts';
import { GeocodeResult } from '@/types/resource';
import { ONE_DAY, stableHash, withCache } from '@/utilities/withCache';

const GEOCODE_CACHE_TTL = 7 * ONE_DAY;

type GeocodingProvider = 'mapbox' | 'opencage';

type ForwardGeocodeOptions = {
  locale: string;
  tenantId: string;
  provider?: GeocodingProvider;
  /** Ranks hits near this "lng,lat" first (`geocodeProximity`). */
  proximity?: string;
};

async function forwardGeocodeOrigin(
  address: string,
  options: ForwardGeocodeOptions,
): Promise<GeocodeResult[]> {
  const { locale, tenantId, provider, proximity } = options;

  const query: GeocodingControllerForwardGeocodeParams = {
    address,
    limit: 5,
    ...(provider ? { provider } : {}),
    ...(proximity ? { proximity } : {}),
  };

  const response = await geocodingApiClient.geocodingControllerForwardGeocode(
    query,
    {
      headers: await getApiHeaders(tenantId, locale),
      cache: 'no-store',
    },
  );

  return response.data || [];
}

export async function forwardGeocode(
  address: string,
  options: ForwardGeocodeOptions,
): Promise<GeocodeResult[]> {
  const { locale, tenantId, provider } = options;
  // A public Server Action: the client's value is checked again here.
  const proximity = geocodeProximity(options.proximity?.split(','));
  const normalizedAddress = address.trim().toLowerCase();

  return (
    (await withCache(
      `forward_geocode:${stableHash({
        // v2: hits carry `region_id` (docs/area-search.md).
        v: 2,
        address: normalizedAddress,
        locale,
        provider,
        proximity,
        tenantId,
      })}`,
      () => forwardGeocodeOrigin(address, { ...options, proximity }),
      { redis: true, memory: false, ttl: GEOCODE_CACHE_TTL },
    )) ?? []
  );
}
