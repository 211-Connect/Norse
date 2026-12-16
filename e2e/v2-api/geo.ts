export type LonLat = [longitude: number, latitude: number];

export type Outline = { type: string; coordinates: unknown };

type Ring = number[][];

const EARTH_MILES = 3958.8;
const RADIANS = Math.PI / 180;
const MILES_PER_DEGREE = EARTH_MILES * RADIANS;

export function milesBetween(a: LonLat, b: LonLat) {
  const h =
    Math.sin(((b[1] - a[1]) * RADIANS) / 2) ** 2 +
    Math.cos(a[1] * RADIANS) *
      Math.cos(b[1] * RADIANS) *
      Math.sin(((b[0] - a[0]) * RADIANS) / 2) ** 2;
  return 2 * EARTH_MILES * Math.asin(Math.sqrt(h));
}

const insideRing = ([x, y]: LonLat, ring: Ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
};

const milesToSegment = ([lon, lat]: LonLat, a: number[], b: number[]) => {
  const xScale = MILES_PER_DEGREE * Math.cos(lat * RADIANS);
  const ax = (a[0] - lon) * xScale;
  const ay = (a[1] - lat) * MILES_PER_DEGREE;
  const dx = (b[0] - lon) * xScale - ax;
  const dy = (b[1] - lat) * MILES_PER_DEGREE - ay;
  const length = dx * dx + dy * dy;
  const t =
    length === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length));
  return Math.hypot(ax + t * dx, ay + t * dy);
};

export function milesToOutline(point: LonLat, outline: Outline) {
  const polygons = (
    outline.type === 'Polygon' ? [outline.coordinates] : outline.coordinates
  ) as Ring[][];
  let best = Number.POSITIVE_INFINITY;
  for (const [outer, ...holes] of polygons) {
    if (insideRing(point, outer) && !holes.some((h) => insideRing(point, h))) {
      return 0;
    }
    for (const ring of [outer, ...holes]) {
      for (let i = 1; i < ring.length; i++) {
        best = Math.min(best, milesToSegment(point, ring[i - 1], ring[i]));
      }
    }
  }
  return best;
}
