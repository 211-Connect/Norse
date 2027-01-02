import qs from 'qs';

import { type SearchPin } from '@/app/(app)/features/search/utils/map-pins';
import { getApiHeaders } from '@/lib/api';
import { SearchPinsResponseDto } from '@/lib/api/generated/data-contracts';
import { createLogger } from '@/lib/logger';
import {
  type CacheConfig,
  ONE_HOUR,
  type Seconds,
  stableHash,
  withCache,
} from '@/utilities/withCache';

import { API_URL } from '../lib/constants';
import { isWholeDirectoryPins } from '../lib/search-params';
import { fetchWrapper } from '../lib/fetchWrapper';
import { formatAddressForDisplay } from '../lib/utils';

const log = createLogger('search-pins');

async function findResourcePinsOrigin(
  params: Record<string, unknown>,
  locale: string,
  tenantId: string,
): Promise<SearchPin[] | null> {
  try {
    const data = await fetchWrapper<SearchPinsResponseDto>(
      `${API_URL}/search/pins?${qs.stringify(params)}`,
      { headers: await getApiHeaders(tenantId, locale) },
    );

    return (
      data?.pins.map((pin) => ({
        id: pin.id,
        resourceId: pin.service_at_location_id,
        name: pin.name,
        address:
          formatAddressForDisplay(
            pin.physical_address as Parameters<
              typeof formatAddressForDisplay
            >[0],
          ) ?? '',
        coordinates: pin.coordinates as [number, number],
      })) ?? null
    );
  } catch (err) {
    log.error({ err, tenantId, locale }, 'Search pins API error');
    return null;
  }
}

/**
 * Longer than the 1 h of search results: pins are large (up to 10,000 per
 * search), so after an import the map can lag the list by up to 5 h.
 */
const SEARCH_PINS_CACHE_TTL = 6 * ONE_HOUR;

export function cachePins(
  request: unknown,
  locale: string,
  tenantId: string,
  load: () => Promise<SearchPin[] | null>,
  options: Pick<CacheConfig, 'ttl' | 'refresh' | 'redisWrite'> = {},
  shouldCache?: (pins: SearchPin[] | null) => boolean,
): Promise<SearchPin[] | null> {
  return withCache(
    `search_pins:${tenantId}:${locale}:${stableHash(request)}`,
    load,
    { ttl: SEARCH_PINS_CACHE_TTL, ...options, redis: true, memory: false },
    shouldCache,
  );
}

/**
 * Pins for every result of a search, or null when the Norse API fails. Not a
 * Server Action: only `/api/search-pins` calls it, with the tenant of the host.
 *
 * @param params  From `parsePinsQuery`; `locale` and `tenant_id` are set here.
 */
export async function findResourcePins(
  params: Record<string, unknown>,
  locale: string,
  tenantId: string,
  /**
   * Redis TTL (default 6 h) and refresh. Only the whole directory's pins
   * (`isWholeDirectoryPins`) are written.
   */
  options: { ttl?: Seconds; refresh?: boolean } = {},
): Promise<SearchPin[] | null> {
  const request = { ...params, locale, tenant_id: tenantId };

  return cachePins(
    request,
    locale,
    tenantId,
    () => findResourcePinsOrigin(request, locale, tenantId),
    // An empty list is cached too: a search with no located results stays one.
    // Every request reads Redis, but only the whole directory's pins are
    // written: 98% of other searches' pins were never read again, even for
    // searches whose results are cached.
    { ...options, redisWrite: isWholeDirectoryPins(params) },
  ).catch((err) => {
    log.error({ err, tenantId, locale }, 'Search pins cache error');
    return null;
  });
}
