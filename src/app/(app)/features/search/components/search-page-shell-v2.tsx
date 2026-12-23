'use client';

import { useAtomValue, useSetAtom } from 'jotai';
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';

import { useViewMode } from '@/app/(app)/shared/context/view-mode-provider';
import { cn } from '@/app/(app)/shared/lib/utils';

import type { SearchIntent } from '@/app/(app)/features/search/intent';
import type { LegacyAiClarifyState } from '@/app/(app)/features/search/intent';
import { SearchCardLayoutConfig } from '@/app/(app)/features/search/types/card-layout-config';
import { useBreakpoint } from '@/app/(app)/shared/hooks/use-breakpoint';
import { resultsViewAtom } from '@/app/(app)/shared/store/results';

import { useSearchResults } from '../context/search-results-context';
import { useUrlViewState } from '../hooks/useUrlViewState';
import { locationCardHostAtom, toolbarHostAtom } from '../v2/desktop-slots';
import { FilterPanel } from './filter/filter-panel';
import { FilterColumnV2, useHasFilterColumn } from './filter/filter-column-v2';
import { FilterPanelV2Refine } from './filter/filter-panel-v2';
import { MapContainer } from './map-container';
import { PhoneMapBar } from './phone-map-bar';
import { ResultsSection } from './results-section';
import { ResultsViewToggle } from './results-view-toggle';

function useShellTop(ref: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const measure = () => {
      const shell = ref.current;
      if (!shell) return;
      const box = shell.getBoundingClientRect();
      const below = document.body.getBoundingClientRect().bottom - box.bottom;
      shell.style.setProperty('--shell-top', `${box.top + window.scrollY}px`);
      shell.style.setProperty('--shell-bottom', `${Math.max(below, 0)}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, [ref]);
}

type SearchPageShellV2Props = {
  aiSearchAlert?: string;
  cardLayout: SearchCardLayoutConfig;
  hideSupplementaryContent: boolean;
  legacyAiClarifyState?: LegacyAiClarifyState;
  onLegacyAiClarifyAction: () => void;
  searchIntent?: SearchIntent;
  resultsHeader?: ReactNode;
  resultsFooter?: ReactNode;
};

export function SearchPageShellV2({
  aiSearchAlert,
  cardLayout,
  hideSupplementaryContent,
  legacyAiClarifyState,
  onLegacyAiClarifyAction,
  searchIntent,
  resultsHeader,
  resultsFooter,
}: SearchPageShellV2Props) {
  useUrlViewState();
  const wide = useBreakpoint(768);
  const { results } = useSearchResults();
  const hasFilterColumn = useHasFilterColumn();
  const viewMode = useViewMode();
  const view = hideSupplementaryContent ? 'simple' : viewMode;
  const mapChosen =
    useAtomValue(resultsViewAtom) === 'map' && results.length > 0;

  const phoneMap = mapChosen && !wide;

  const [mapOpened, setMapOpened] = useState(false);
  if (mapChosen && !mapOpened) setMapOpened(true);

  const shellRef = useRef<HTMLDivElement>(null);
  useShellTop(shellRef);
  const setToolbarHost = useSetAtom(toolbarHostAtom);
  const setLocationCardHost = useSetAtom(locationCardHostAtom);

  useEffect(() => {
    if (!phoneMap) return;
    const { style } = document.documentElement;
    style.overflow = 'hidden';
    return () => {
      style.overflow = '';
    };
  }, [phoneMap]);

  return (
    <div
      ref={shellRef}
      className={cn(
        'group/view flex h-full w-full flex-col md:max-lg:relative md:max-lg:isolate md:max-lg:z-0 lg:h-[calc(100dvh-var(--shell-top,6.5rem)-var(--shell-bottom,0px))] lg:min-h-96 lg:overflow-hidden',
        phoneMap && 'fixed inset-0 z-40 h-dvh bg-white',
      )}
      data-testid="search-shell"
      data-view={view}
    >
      <div
        className={
          phoneMap
            ? 'hidden'
            : cn(
                'max-md:contents md:relative md:z-30 md:flex md:items-start md:gap-2 md:border-b md:bg-white md:px-2.5 md:py-2 print:hidden',
                !hideSupplementaryContent &&
                  'max-md:[&_[data-slot=place-controls]:not([data-open])]:hidden md:[&_[data-slot=place-controls]]:hidden',
              )
        }
        data-testid="search-toolbar-row"
      >
        <FilterPanel
          legacyAiClarifyState={legacyAiClarifyState}
          onLegacyAiClarifyAction={onLegacyAiClarifyAction}
          searchIntent={searchIntent}
          refine={<FilterPanelV2Refine />}
          toolbar
        />
        {wide && <div ref={setToolbarHost} className="min-w-0 flex-1" />}
      </div>
      {phoneMap && <PhoneMapBar />}
      {!hideSupplementaryContent && (
        <div
          className={cn(
            'max-md:contents md:relative md:flex md:min-h-0 md:flex-1 md:[--filter-col:0px] group-data-[view=expert]/view:md:[--filter-col:16rem]',
            hasFilterColumn && 'min-[1400px]:md:[--filter-col:16rem]',
          )}
        >
          {wide && (
            <div
              ref={setLocationCardHost}
              className="map-location-card absolute top-4 left-[calc(var(--filter-col)+50%+1rem)] z-20 w-fit max-w-[calc(50%-2rem)] lg:left-[calc(var(--filter-col)+min(50%,560px)+1rem)] lg:max-w-[calc(100%-var(--filter-col)-min(50%,560px)-2rem)] print:hidden"
              data-testid="map-location-card"
            />
          )}
          {wide && <FilterColumnV2 />}
          <ResultsSection
            cardLayout={cardLayout}
            aiSearchAlert={aiSearchAlert}
            header={resultsHeader}
            footer={resultsFooter}
            className={cn(
              'md:w-1/2 md:max-w-none lg:w-[min(50%,560px)] lg:max-w-none lg:shrink-0 xl:max-w-none print:w-full',
              mapChosen && 'max-md:hidden',
            )}
          />
          {(wide || mapOpened || mapChosen) && (
            <MapContainer
              phoneView={!wide}
              className={mapChosen ? 'md:w-1/2' : 'max-md:hidden md:w-1/2'}
            />
          )}
          <ResultsViewToggle />
        </div>
      )}
    </div>
  );
}
