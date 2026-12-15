import { userCoordinatesAtom } from '@/app/(app)/shared/store/search';
import {
  requestUserCoords,
  syncUserCoordsCookie,
} from '@/lib/analytics-context/user-coords-client';
import { useSetAtom } from 'jotai';
import { useEffect } from 'react';

type Args = {
  isDialogOpen: boolean;
};

export const useUserLocationNavigator = ({ isDialogOpen }: Args) => {
  const setUserCoordinates = useSetAtom(userCoordinatesAtom);

  // On page load: renew or clear the `user-coords` cookie for Norse-API (ISS-2945).
  useEffect(() => syncUserCoordsCookie(), []);

  useEffect(() => {
    if (!isDialogOpen) return;

    // Also stores the `user-coords` cookie for Norse-API (ISS-2945).
    requestUserCoords({
      onPosition: (longitude, latitude) =>
        setUserCoordinates([longitude, latitude]),
      onError: () => setUserCoordinates([]),
    });
  }, [isDialogOpen, setUserCoordinates]);
};
