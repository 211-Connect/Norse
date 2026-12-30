'use client';

import { useEffect } from 'react';

import { syncUserCoordsCookie } from '@/lib/analytics-context/user-coords-client';

/**
 * On every page load: renews the `user-coords` cookie while the visitor allows location, clears it
 * otherwise (ISS-2945). In the app providers, so it runs on v2 search pages too, which have no search
 * dialog (ISS-3146). Renders nothing.
 */
export function UserCoordsSync() {
  useEffect(() => syncUserCoordsCookie(), []);
  return null;
}
