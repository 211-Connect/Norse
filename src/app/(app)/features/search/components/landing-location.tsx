'use client';

import { useAtomValue } from 'jotai';
import { MapPin } from 'lucide-react';
import { useContext, useEffect, useRef, useState } from 'react';

import { LocationSearchBar } from '@/app/(app)/shared/components/search/location-search-bar';
import { MainSearchLayoutContext } from '@/app/(app)/shared/components/search/main-search-layout/main-search-layout-context';
import {
  LocationCookieSnapshot,
  restoreLocationCookies,
  snapshotLocationCookies,
} from '@/app/(app)/shared/lib/location-cookies';
import { useFlag } from '@/app/(app)/shared/hooks/use-flag';
import { CHANGE_PLACE_INPUT_ID } from '@/app/(app)/shared/lib/constants';
import { isEverywhereLocation } from '@/app/(app)/shared/lib/search-utils';
import { cn } from '@/app/(app)/shared/lib/utils';
import {
  searchCoordinatesAtom,
  searchLocationAtom,
  searchRegionAtom,
} from '@/app/(app)/shared/store/search';

import {
  isPickedPlace,
  landingLocationLabel,
  locationChanges,
  PlaceBeforeChange,
  restorePlace,
} from '../v2/landing';
import { useV2Navigate } from '../v2/use-v2-search';

const BUTTON =
  'text-primary flex min-h-11 min-w-11 cursor-pointer items-center justify-center px-2 text-sm font-semibold';

export function LandingLocation({
  onEverywhere,
  onReplacing,
  keepInUrl = true,
}: {
  onEverywhere?: () => void;
  onReplacing?: (place: PlaceBeforeChange | null) => void;
  keepInUrl?: boolean;
}) {
  const searchLocation = useAtomValue(searchLocationAtom);
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const searchRegion = useAtomValue(searchRegionAtom);
  const { write } = useV2Navigate();
  const requireLocation = useFlag('requireUserLocation');
  const [changing, setChanging] = useState(false);
  const label = landingLocationLabel(searchLocation);
  const lastLocation = useRef(searchLocation);
  const setSearch = useContext(MainSearchLayoutContext)?.setSearch;
  const before = useRef<
    (PlaceBeforeChange & { cookies: LocationCookieSnapshot }) | null
  >(null);

  useEffect(
    () => () => {
      const saved = before.current;
      if (keepInUrl || !saved) return;
      restoreLocationCookies(saved.cookies);
      setSearch?.((prev) => restorePlace(prev, saved));
    },
    [],
  );

  const startChange = () => {
    before.current = {
      location: searchLocation,
      coordinates: searchCoordinates,
      region: searchRegion,
      cookies: snapshotLocationCookies(),
    };
    setChanging(true);
  };

  const restoreAfterClose = useRef<typeof before.current>(null);
  const cancelChange = () => {
    restoreAfterClose.current = before.current;
    before.current = null;
    setChanging(false);
  };

  useEffect(() => {
    if (lastLocation.current === searchLocation) return;
    lastLocation.current = searchLocation;
    if (!changing) return;
    if (isEverywhereLocation(searchLocation)) {
      before.current = null;
      setChanging(false);
      onEverywhere?.();
    } else if (isPickedPlace(searchCoordinates, searchRegion)) {
      if (keepInUrl) {
        write(locationChanges(searchLocation, searchCoordinates, searchRegion));
      }
      before.current = null;
      setChanging(false);
    }
  }, [searchLocation]);

  useEffect(() => {
    if (changing) {
      document.getElementById(CHANGE_PLACE_INPUT_ID)?.focus();
      return;
    }
    const saved = restoreAfterClose.current;
    restoreAfterClose.current = null;
    if (!saved) return;
    restoreLocationCookies(saved.cookies);
    setSearch?.((prev) => restorePlace(prev, saved));
  }, [changing]);

  useEffect(() => {
    onReplacing?.(changing ? before.current : null);
  }, [changing]);

  if (changing) {
    return (
      <div
        className="flex w-full items-start gap-2 pt-2"
        data-testid="landing-location"
      >
        <div className="min-w-0 flex-1">
          <LocationSearchBar
            inputId={CHANGE_PLACE_INPUT_ID}
            className="w-full"
            listClassName="z-30 rounded-md border border-gray-300 shadow-lg"
            anchorList="input"
            commitAfterLoad
            rankEverywhere
            clearTo="empty"
            myLocationInList
            excludeEverywhere={requireLocation}
          />
        </div>
        <button
          type="button"
          className={cn(BUTTON, '-mt-[5px]')}
          data-testid="landing-location-cancel"
          data-skip-blur-pick
          onClick={cancelChange}
        >
          Cancel
        </button>
      </div>
    );
  }

  return (
    <div
      className="flex w-full items-center gap-1 pt-2 text-sm"
      data-testid="landing-location"
    >
      <MapPin className="text-primary size-4 shrink-0" aria-hidden="true" />
      {label && (
        <span className="min-w-0 flex-1 truncate" title={label}>
          Near {label}
        </span>
      )}
      <button
        type="button"
        className={BUTTON}
        aria-label={label ? `Change location: ${label}` : undefined}
        data-testid="landing-location-change"
        onClick={startChange}
      >
        {label ? 'Change' : 'Add your location'}
      </button>
    </div>
  );
}
