// Server-only. Not a `'use server'` module, which would make every export a public endpoint
// (docs/public-endpoint-protection.md). Client components call `serverActions/geocoding`.
import { geocodeProximity } from '@/app/(app)/shared/lib/geocode-proximity';
import { geocodingApiClient, getApiHeaders } from '@/lib/api';
import {
  GeocodingControllerForwardGeocodeParams,
  GeocodingControllerReverseGeocodeData,
} from '@/lib/api/generated/data-contracts';
import {
  type BeforeFetch,
  retryIfLimited,
} from '@/lib/public-endpoint/uncached';
import { GeocodeResult } from '@/types/resource';
import {
  type CacheKey,
  ONE_DAY,
  stableHash,
  withCache,
} from '@/utilities/withCache';

const GEOCODE_CACHE_TTL = 7 * ONE_DAY;

export type GeocodingProvider = 'mapbox' | 'opencage';

export type ForwardGeocodeOptions = {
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

/** Geocodes for the server itself (a deep link without coordinates). */
export const forwardGeocode = (
  address: string,
  options: ForwardGeocodeOptions,
): Promise<GeocodeResult[]> =>
  retryIfLimited(() => lookUpAddress(address, options));

/** `beforeFetch` runs only when the answer is not cached. */
export async function lookUpAddress(
  address: string,
  options: ForwardGeocodeOptions,
  beforeFetch?: BeforeFetch,
): Promise<GeocodeResult[]> {
  const { locale, tenantId, provider } = options;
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
      async () => {
        await beforeFetch?.();
        return forwardGeocodeOrigin(address, { ...options, proximity });
      },
      { redis: true, memory: false, ttl: GEOCODE_CACHE_TTL },
    )) ?? []
  );
}

export type ReverseGeocodeOptions = {
  locale: string;
  tenantId: string;
  provider?: GeocodingProvider;
};

/** `beforeFetch` runs only when the answer is not cached. */
export async function lookUpCoordinates(
  coords: string,
  options: ReverseGeocodeOptions,
  beforeFetch?: BeforeFetch,
): Promise<GeocodeResult[]> {
  const { locale, tenantId, provider } = options;

  const hash = stableHash({
    coords,
    locale,
    provider: provider ?? 'mapbox',
  });
  const cacheKey: CacheKey = `reverse_geocode:${hash}`;

  const data = await withCache(
    cacheKey,
    async () => {
      await beforeFetch?.();
      const response = await geocodingApiClient.request<
        GeocodingControllerReverseGeocodeData,
        void
      >({
        path: '/geocoding/reverse',
        method: 'GET',
        query: {
          coordinates: coords,
          ...(provider ? { provider } : {}),
        },
        format: 'json',
        headers: await getApiHeaders(tenantId, locale),
        cache: 'no-store',
      });

      return response.data || [];
    },
    { redis: true, memory: false, ttl: GEOCODE_CACHE_TTL },
  );

  return data || [];
}
