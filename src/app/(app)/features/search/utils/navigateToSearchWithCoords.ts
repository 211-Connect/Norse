// Server-only: the search page calls this directly. It is not a Server Action: nothing on the client
// imports it, and a `'use server'` export is a public POST endpoint (tests/search-server-actions.test.ts).
import { redirect } from 'next/navigation';
import { createLogger } from '@/lib/logger';
import { forwardGeocode } from '@/app/(app)/shared/serverActions/geocoding/forwardGeocode';
import { FindResourcesQuery } from '@/app/(app)/shared/services/search-service';
import {
  rewriteSearchUrl,
  type RawSearchParams,
} from '@/app/(app)/features/search/intent';

const log = createLogger('navigateToSearchWithCoords');

/**
 * Server-only: called by the search page when a deep link has a location
 * but no coordinates. Deliberately not a `'use server'` module, which would
 * make it a publicly callable action.
 */
export async function navigateToSearchWithCoords(
  locale: string,
  tenantId: string,
  searchQuery: FindResourcesQuery,
  rawParams: RawSearchParams,
) {
  log.debug(
    { searchQuery, locale },
    'No coordinates provided for location; attempting forward geocode',
  );

  if (!searchQuery.location) {
    log.warn(
      { searchQuery, locale },
      'No location provided for forward geocode; cannot navigate to search with coordinates',
    );
    return;
  }

  const [placeMetadata] = await forwardGeocode(searchQuery.location, {
    locale,
    tenantId,
  });

  if (placeMetadata) {
    // The URL as received with the geocoded coords: lifted and serialized, so a repeated key is kept as its
    // first value instead of `key[n]` (ISS-2409).
    redirect(
      rewriteSearchUrl(
        rawParams,
        (intent) => ({
          ...intent,
          coords: { stated: true, value: placeMetadata.coordinates },
          // An area (state, county, city, ZIP) is searched as its shape: docs/area-search.md.
          ...(placeMetadata.region_id && {
            region: { stated: true, value: placeMetadata.region_id },
            distance: { stated: false },
          }),
        }),
        { newSearch: false, basePath: `/${locale}` },
      ),
    );
  } else {
    log.warn(
      { searchQuery, locale },
      'Forward geocode failed; continuing without coordinates',
    );
  }
}

const PLACE_CENTER_TOLERANCE_DEGREES = 0.01;

export function isPlaceCenter(
  coordinates: readonly number[] | null | undefined,
  center: readonly number[] | null | undefined,
): boolean {
  if (!coordinates || !center || coordinates.length < 2 || center.length < 2)
    return false;
  return (
    Math.abs(coordinates[0] - center[0]) <= PLACE_CENTER_TOLERANCE_DEGREES &&
    Math.abs(coordinates[1] - center[1]) <= PLACE_CENTER_TOLERANCE_DEGREES
  );
}

/**
 * A link with a distance is a "Within N miles" search: it stays a point and is never turned into its area.
 */
export function shouldResolvePlaceRegion(
  searchQuery: Pick<
    FindResourcesQuery,
    'location' | 'coordinates' | 'region' | 'distance'
  >,
): boolean {
  return Boolean(
    searchQuery.location &&
    searchQuery.coordinates &&
    !searchQuery.region &&
    !searchQuery.distance,
  );
}

/**
 * Server-only: a link that names a place and carries that place's center as coords (`location=Seattle&coords=...`)
 * is the place itself, so it is searched as its area like a picked suggestion. Any other coords stay a point.
 */
export async function navigateToPlaceRegion(
  locale: string,
  tenantId: string,
  searchQuery: FindResourcesQuery,
  rawParams: RawSearchParams,
) {
  if (!shouldResolvePlaceRegion(searchQuery)) return;
  const [place] = await forwardGeocode(searchQuery.location as string, {
    locale,
    tenantId,
  });
  const regionId = place?.region_id;
  if (!regionId) return;
  if (!isPlaceCenter(searchQuery.coordinates, place.coordinates)) return;
  redirect(
    rewriteSearchUrl(
      rawParams,
      (intent) => ({
        ...intent,
        region: { stated: true, value: regionId },
        distance: { stated: false },
      }),
      { newSearch: false, basePath: `/${locale}` },
    ),
  );
}
