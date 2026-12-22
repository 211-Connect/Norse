'use server';

import { consumeEndpointLimit, guardAction } from '@/lib/public-endpoint';
import { withUncachedLimit } from '@/lib/public-endpoint/uncached';
import { isValidLocale } from '@/payload/i18n/locales';
import { GeocodeResult } from '@/types/resource';

import {
  type ForwardGeocodeOptions,
  lookUpAddress,
} from '../../services/geocoding-service';

const MAX_ADDRESS_LENGTH = 300;

/**
 * Place suggestions for the location field. A public endpoint in front of a
 * paid geocoder (docs/public-endpoint-protection.md). Not sent to Arcjet: it
 * runs as a person types, so it would use up their per-IP limit. Null when
 * refused.
 */
export async function forwardGeocode(
  address: string,
  options: ForwardGeocodeOptions,
): Promise<GeocodeResult[] | null> {
  const { locale, provider, proximity } = options ?? {};
  if (typeof address !== 'string' || address.length > MAX_ADDRESS_LENGTH) {
    return [];
  }
  if (!address.trim() || !isValidLocale(locale)) return [];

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
      lookUpAddress(
        address,
        {
          locale,
          tenantId,
          provider: provider === 'opencage' ? 'opencage' : undefined,
          proximity: typeof proximity === 'string' ? proximity : undefined,
        },
        beforeFetch,
      ),
    null,
  );
}
