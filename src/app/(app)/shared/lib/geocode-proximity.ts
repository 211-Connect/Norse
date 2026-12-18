/**
 * The tenant's map center as the geocoder's `proximity` ("lng,lat"), so "Rochester"
 * on a Minnesota site suggests Rochester, Minnesota first (docs/area-search.md).
 * None for a center that is not a valid [lng, lat] pair, which Norse-API refuses.
 */
export function geocodeProximity(
  center: readonly unknown[] | null | undefined,
): string | undefined {
  if (!Array.isArray(center) || center.length !== 2) return undefined;
  const [lng, lat] = center.map(Number);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return undefined;
  if (Math.abs(lng) > 180 || Math.abs(lat) > 90) return undefined;
  return `${lng.toFixed(1)},${lat.toFixed(1)}`;
}
