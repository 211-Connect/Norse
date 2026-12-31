'use client';

import { useAtomValue, useSetAtom } from 'jotai';
import { AlignJustifyIcon, Search } from 'lucide-react';
import { useEffect, useRef, useTransition } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { UseMyLocationButton } from '@/app/(app)/shared/components/search/use-my-location-button';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { SEARCH_INPUT_ID } from '@/app/(app)/shared/lib/constants';
import { buildSearchLocationPayload } from '@/app/(app)/shared/lib/search-location-meta';
import { mobileMenuOpenAtom } from '@/app/(app)/shared/store/dialogs';
import { resultsViewAtom } from '@/app/(app)/shared/store/results';
import {
  searchCoordinatesAtom,
  searchTermAtom,
  userCoordinatesAtom,
} from '@/app/(app)/shared/store/search';

import { useNavigateAiSearch } from '../hooks';
import { locationCardHostAtom } from '../v2/desktop-slots';
import { FilterPanelV2Emergency } from './filter/filter-panel-v2';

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
  const { t } = useTranslation('common');
  const searchTerm = useAtomValue(searchTermAtom);
  const setView = useSetAtom(resultsViewAtom);
  const openMenu = useSetAtom(mobileMenuOpenAtom);
  const setLocationCardHost = useSetAtom(locationCardHostAtom);

  const editSearch = () => {
    flushSync(() => setView('list'));
    document.getElementById(SEARCH_INPUT_ID)?.focus();
  };

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex flex-col items-start gap-2 print:hidden">
      <div className="border-control-border pointer-events-auto flex h-12 w-full items-center border-b bg-white shadow-sm">
        <button
          type="button"
          aria-label={
            searchTerm
              ? t('search.edit_your_search', 'Edit your search: {{term}}', {
                  term: searchTerm,
                  interpolation: { escapeValue: false },
                })
              : t('search.search_again', 'Search again')
          }
          className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 px-4 text-left text-sm"
          data-testid="map-search-bar"
          onClick={editSearch}
        >
          <Search className="text-primary size-4 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {searchTerm || t('search.search_again', 'Search again')}
          </span>
        </button>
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
        className="pointer-events-auto mx-2.5 self-stretch empty:hidden"
        data-testid="map-location-card"
      />
      <div className="ml-2.5">
        <UseMyLocationOnMap />
      </div>
    </div>
  );
}
