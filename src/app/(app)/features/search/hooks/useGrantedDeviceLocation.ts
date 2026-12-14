import { useAtom } from 'jotai';
import { useEffect } from 'react';

import { userCoordinatesAtom } from '@/app/(app)/shared/store/search';

/**
 * Reads the device's position for the map, only when the visitor has already
 * allowed it: the map never asks. Kept in memory, never in a cookie, so the
 * exact position doesn't travel with every request.
 */
export function useGrantedDeviceLocation() {
  const [coordinates, setCoordinates] = useAtom(userCoordinatesAtom);
  const hasCoordinates = coordinates.length === 2;

  useEffect(() => {
    if (hasCoordinates || !navigator.geolocation || !navigator.permissions) {
      return;
    }

    let cancelled = false;
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((status) => {
        if (cancelled || status.state !== 'granted') return;

        navigator.geolocation.getCurrentPosition(
          (position) => {
            if (cancelled) return;
            setCoordinates([
              position.coords.longitude,
              position.coords.latitude,
            ]);
          },
          () => {},
          { enableHighAccuracy: false, timeout: 5000, maximumAge: 60_000 },
        );
      })
      .catch(() => {
        // Browsers without the geolocation permission query: no dot.
      });

    return () => {
      cancelled = true;
    };
  }, [hasCoordinates, setCoordinates]);

  return hasCoordinates ? (coordinates as [number, number]) : null;
}
