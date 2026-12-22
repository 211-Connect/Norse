/**
 * The `user-coords` cookie (ISS-2945, docs/analytics-context-headers.md): where the visitor is, rounded to
 * about 1 km by the browser, as `longitude_latitude`. The browser sets it (`user-coords-client.ts`); the
 * render turns it into Norse-API's `x-user-coords` header (`context-headers.ts`).
 */

export const USER_COORDS_COOKIE = 'user-coords';

/**
 * `x-user-coords` (`longitude,latitude`) for the cookie's value, or `undefined` when it is not two numbers.
 * The cookie is user-controlled, so only its format is let through; Norse-API checks the range and rounds.
 */
export function userCoordsFromCookie(
  value: string | undefined,
): string | undefined {
  const match = /^(-?\d{1,3}(?:\.\d+)?)_(-?\d{1,2}(?:\.\d+)?)$/.exec(
    value ?? '',
  );
  return match ? `${match[1]},${match[2]}` : undefined;
}

/**
 * The cookie as `[longitude, latitude]` for the cache-hit `search` event's `userCoordinates` (ISS-3169), by the
 * same format check as `userCoordsFromCookie`; `undefined` when it is not two numbers.
 */
export function userCoordinatesFromCookie(
  value: string | undefined,
): [number, number] | undefined {
  const coords = userCoordsFromCookie(value);
  if (!coords) return undefined;
  const [lng, lat] = coords.split(',').map(Number);
  return [lng, lat];
}
