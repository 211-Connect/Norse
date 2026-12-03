const EARTH_RADIUS_MILES = 3958.8;

export type Point = [number, number];

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

function asPoint(value: unknown): Point | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  const lon = Number(value[0]);
  const lat = Number(value[1]);
  if (value[0] === null || value[1] === null) return null;
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  if (Math.abs(lon) > 180 || Math.abs(lat) > 90) return null;
  return [lon, lat];
}

export function pointFromCoordsParam(param: string | null | undefined) {
  if (!param) return null;
  return asPoint(param.split(','));
}

export function pointFromLocation(
  location: { coordinates?: unknown } | null | undefined,
) {
  return asPoint(location?.coordinates);
}

export function distanceMiles(from: Point, to: Point): number {
  const dLat = toRadians(to[1] - from[1]);
  const dLon = toRadians(to[0] - from[0]);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(from[1])) *
      Math.cos(toRadians(to[1])) *
      Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function cardDistanceLabel(
  person: Point | null,
  hit: Point | null,
  unit: string,
): string | null {
  if (!person || !hit) return null;
  const miles = distanceMiles(person, hit);
  const text = miles < 10 ? miles.toFixed(1) : String(Math.round(miles));
  return `${text} ${unit}`;
}
