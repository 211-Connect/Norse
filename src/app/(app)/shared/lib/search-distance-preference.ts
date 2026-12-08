import { deleteCookie, getCookie, setCookie } from 'cookies-next/client';

import { USER_PREF_DISTANCE } from './constants';

/**
 * Saves an address search's radius for the next visit. An area search's
 * radius (miles past its outline) is never saved: it lives in the URL only,
 * so a shared area link never picks up a visitor's radius (docs/area-search.md).
 */
export function persistSearchDistancePreference(value: string) {
  if (value === '0') {
    deleteCookie(USER_PREF_DISTANCE, { path: '/' });
    return;
  }

  setCookie(USER_PREF_DISTANCE, value, { path: '/' });
}

/**
 * The radius a search starts with when its location changes kind: "Area only"
 * (`0`) for an area, else the visitor's saved radius, else the tenant default.
 */
export function startingDistance(region: string, defaultRadius?: number) {
  if (region) return '0';
  return (
    getCookie(USER_PREF_DISTANCE)?.toString().trim() ||
    defaultRadius?.toString() ||
    '0'
  );
}
