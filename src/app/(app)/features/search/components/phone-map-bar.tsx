'use client';

import { useAtomValue, useSetAtom } from 'jotai';
import { Search } from 'lucide-react';
import { useEffect, useRef, useTransition } from 'react';
import { flushSync } from 'react-dom';

import { UseMyLocationButton } from '@/app/(app)/shared/components/search/use-my-location-button';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { SEARCH_INPUT_ID } from '@/app/(app)/shared/lib/constants';
import { buildSearchLocationPayload } from '@/app/(app)/shared/lib/search-location-meta';
import { resultsViewAtom } from '@/app/(app)/shared/store/results';
import {
  searchCoordinatesAtom,
  searchTermAtom,
  userCoordinatesAtom,
} from '@/app/(app)/shared/store/search';

import { useNavigateAiSearch } from '../hooks';

function UseMyLocationOnMap() {
  const appConfig = useAppConfig();
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const userCoordinates = useAtomValue(userCoordinatesAtom);
  const [, startTransition] = useTransition();
  const navigate = useNavigateAiSearch({ startTransition });
  const coordinatesAtTap = useRef<string | null>(null);

  useEffect(() => {
    if (coordinatesAtTap.current === null) return;
    if (coordinatesAtTap.current === searchCoordinates.join(',')) return;
    coordinatesAtTap.current = null;
    navigate({
      locationPayload: buildSearchLocationPayload(
        searchCoordinates,
        userCoordinates,
        appConfig.tenantId,
      ),
    });
  }, [appConfig.tenantId, navigate, searchCoordinates, userCoordinates]);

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
  const searchTerm = useAtomValue(searchTermAtom);
  const setView = useSetAtom(resultsViewAtom);

  const editSearch = () => {
    flushSync(() => setView('list'));
    document.getElementById(SEARCH_INPUT_ID)?.focus();
  };

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex flex-col items-start gap-2 print:hidden">
      <button
        type="button"
        aria-label={
          searchTerm ? `Edit your search: ${searchTerm}` : 'Search again'
        }
        className="border-control-border pointer-events-auto flex h-12 w-full cursor-pointer items-center gap-2 border-b bg-white px-4 text-left text-sm shadow-sm"
        data-testid="map-search-bar"
        onClick={editSearch}
      >
        <Search className="text-primary size-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{searchTerm || 'Search again'}</span>
      </button>
      <div className="ml-2.5">
        <UseMyLocationOnMap />
      </div>
    </div>
  );
}
