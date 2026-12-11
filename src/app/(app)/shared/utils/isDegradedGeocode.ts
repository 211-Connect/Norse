import { GeocodeResult } from '@/types/resource';

const REGION_PLACE_TYPES = ['place', 'district', 'region', 'postcode'];

/**
 * A reply whose area hit has no `region_id` may come from a failed Region lookup in the API, which
 * leaves the hit a point. Such a reply is served once but never cached.
 */
export function isDegradedGeocode(results: readonly GeocodeResult[]): boolean {
  return results.some(
    (hit) =>
      hit.region_id === null &&
      REGION_PLACE_TYPES.includes(hit.place_type?.[0] ?? ''),
  );
}
