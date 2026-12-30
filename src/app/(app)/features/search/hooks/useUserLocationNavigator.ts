import { userCoordinatesAtom } from '@/app/(app)/shared/store/search';
import { requestUserCoords } from '@/lib/analytics-context/user-coords-client';
import { useSetAtom } from 'jotai';
import { useEffect } from 'react';

type Args = {
  isDialogOpen: boolean;
};

export const useUserLocationNavigator = ({ isDialogOpen }: Args) => {
  const setUserCoordinates = useSetAtom(userCoordinatesAtom);

  // The cookie is renewed or cleared on every page load by `UserCoordsSync` (ISS-3146).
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
