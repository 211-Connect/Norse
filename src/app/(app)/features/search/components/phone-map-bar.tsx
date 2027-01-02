'use client';

import { useAtomValue, useSetAtom } from 'jotai';
import { AlignJustifyIcon } from 'lucide-react';
import { useEffect, useRef, useTransition } from 'react';

import { UseMyLocationButton } from '@/app/(app)/shared/components/search/use-my-location-button';
import { useSearchLocationPayload } from '@/app/(app)/shared/hooks/use-search-location-payload';
import { mobileMenuOpenAtom } from '@/app/(app)/shared/store/dialogs';
import { searchCoordinatesAtom } from '@/app/(app)/shared/store/search';

import { useNavigateAiSearch } from '../hooks';
import { locationCardHostAtom, mapSearchHostAtom } from '../v2/desktop-slots';
import { FilterPanelV2Emergency } from './filter/filter-panel-v2';

function UseMyLocationOnMap() {
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const locationPayload = useSearchLocationPayload();
  const [, startTransition] = useTransition();
  const navigate = useNavigateAiSearch({ startTransition });
  const coordinatesAtTap = useRef<string | null>(null);

  useEffect(() => {
    if (coordinatesAtTap.current === null) return;
    if (coordinatesAtTap.current === searchCoordinates.join(',')) return;
    coordinatesAtTap.current = null;
    navigate({
      placeOnly: true,
      locationPayload: locationPayload(),
    });
  }, [locationPayload, navigate, searchCoordinates]);

  return (
    <div
      className="pointer-events-auto rounded-lg border bg-white shadow-md"
      onClickCapture={() => {
        coordinatesAtTap.current = searchCoordinates.join(',');
      }}
    >
      <UseMyLocationButton />
    </div>
  );
}

export function PhoneMapBar() {
  const openMenu = useSetAtom(mobileMenuOpenAtom);
  const setLocationCardHost = useSetAtom(locationCardHostAtom);
  const setMapSearchHost = useSetAtom(mapSearchHostAtom);

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex flex-col items-start gap-2 print:hidden">
      <div className="border-control-border pointer-events-auto flex min-h-12 w-full items-center border-b py-1.5 bg-white shadow-sm">
        <div
          ref={setMapSearchHost}
          className="group/bar flex min-w-0 flex-1 flex-col gap-3 pl-2.5"
          data-testid="map-search-bar"
        />
        <FilterPanelV2Emergency />
        <button
          type="button"
          aria-label="Toggle navigation menu"
          className="flex size-12 shrink-0 cursor-pointer items-center justify-center"
          data-testid="map-menu-button"
          onClick={() => openMenu(true)}
        >
          <AlignJustifyIcon className="size-6" aria-hidden="true" />
        </button>
      </div>
      <div
        ref={setLocationCardHost}
        className="@container pointer-events-none mr-14 ml-2.5 self-stretch *:pointer-events-auto empty:hidden"
        data-testid="map-location-card"
      />
      <div className="ml-2.5">
        <UseMyLocationOnMap />
      </div>
    </div>
  );
}
