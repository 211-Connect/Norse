import { USER_COORDS_COOKIE } from './user-coords';

/** 2 decimals, about 1 km: enough for a ZIP code or city, not enough to find a home. */
const round2 = (value: number) => Math.round(value * 100) / 100;

/** A year: the cookie follows the geolocation permission (`syncUserCoordsCookie`), not a timer. */
const MAX_AGE = 365 * 24 * 60 * 60;

function writeCookie(value: string, maxAge: number): void {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${USER_COORDS_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`;
}

/**
 * Asks the browser for the visitor's position and stores it, rounded, in the cookie. Used by the search
 * dialog (may prompt) and by `syncUserCoordsCookie` (only while allowed, so no prompt). Denied clears the
 * cookie; a passing failure (no fix, timeout) keeps the last position.
 */
export function requestUserCoords({
  onPosition,
  onError,
}: {
  onPosition?: (longitude: number, latitude: number) => void;
  onError?: (error: GeolocationPositionError) => void;
} = {}): void {
  navigator.geolocation?.getCurrentPosition(
    ({ coords: { longitude, latitude } }) => {
      writeCookie(`${round2(longitude)}_${round2(latitude)}`, MAX_AGE);
      onPosition?.(longitude, latitude);
    },
    (error) => {
      if (error.code === error.PERMISSION_DENIED) writeCookie('', 0);
      onError?.(error);
    },
    { enableHighAccuracy: false, timeout: 5000, maximumAge: 60_000 },
  );
}

/**
 * On page load (`useUserLocationNavigator`): location allowed → renew the position; otherwise → clear
 * the cookie. Location turned off on an open page is noticed on the next load. Returns a cancel function.
 */
export function syncUserCoordsCookie(): () => void {
  let cancelled = false;
  navigator.permissions
    ?.query({ name: 'geolocation' })
    .then(({ state }) => {
      if (cancelled) return;
      if (state === 'granted') requestUserCoords();
      else writeCookie('', 0);
    })
    .catch(() => {}); // older browsers cannot query geolocation: nothing to do
  return () => {
    cancelled = true;
  };
}
