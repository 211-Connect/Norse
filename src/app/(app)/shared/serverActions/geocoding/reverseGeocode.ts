'use server';

import { consumeEndpointLimit, guardAction } from '@/lib/public-endpoint';
import { withUncachedLimit } from '@/lib/public-endpoint/uncached';
import { isValidLocale } from '@/payload/i18n/locales';
import { GeocodeResult } from '@/types/resource';

import { validateCoordsString } from '../../lib/validators';
import {
  lookUpCoordinates,
  type ReverseGeocodeOptions,
} from '../../services/geocoding-service';

const MAX_COORDS_LENGTH = 64;

/**
 * The address at a point ("lng,lat"), for "Use my location" and the search
 * analytics. A public endpoint in front of a paid geocoder, protected like
 * `forwardGeocode`. Null when refused.
 */
export async function reverseGeocode(
  coords: string,
  options: ReverseGeocodeOptions,
): Promise<GeocodeResult[] | null> {
  const { locale, provider } = options ?? {};
  if (
    typeof coords !== 'string' ||
    !coords ||
    coords.length > MAX_COORDS_LENGTH ||
    !validateCoordsString(coords) ||
    !isValidLocale(locale)
  ) {
    return [];
  }

  const guard = await guardAction({
    endpoint: 'geocode',
    access: 'any-public-page',
    clientTenantId: options.tenantId,
  });
  if (!guard.ok) return null;
  const { tenantId } = guard;

  return withUncachedLimit<GeocodeResult[] | null>(
    () => consumeEndpointLimit('geocode', tenantId),
    (beforeFetch) =>
      lookUpCoordinates(
        coords,
        {
          locale,
          tenantId,
          provider: provider === 'opencage' ? 'opencage' : undefined,
        },
        beforeFetch,
      ),
    null,
  );
}
