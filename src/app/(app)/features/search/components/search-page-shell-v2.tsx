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
import { MapControlsAreaContext } from '@/app/(app)/shared/components/map/maplibre/control-padding';
import { HEADER_ID } from '@/app/(app)/shared/lib/constants';
import { headerShrink } from '@/app/(app)/shared/lib/tablet-header';
import { cn } from '@/app/(app)/shared/lib/utils';

import type { SearchIntent } from '@/app/(app)/features/search/intent';
import { SearchCardLayoutConfig } from '@/app/(app)/features/search/types/card-layout-config';
import { useBreakpoint } from '@/app/(app)/shared/hooks/use-breakpoint';
import { resultsViewAtom } from '@/app/(app)/shared/store/results';

import { useCompactToolbar } from '../hooks/use-compact-toolbar';
import { useSearchResults } from '../context/search-results-context';
import { useUrlViewState } from '../hooks/useUrlViewState';
import { locationCardHostAtom, toolbarHostAtom } from '../v2/desktop-slots';
import { isMapShown } from '../v2/url-view-state';
import { useCrisis } from '../v2/use-crisis';
import { FilterPanel } from './filter/filter-panel';
import { FilterColumnV2, useHasFilterColumn } from './filter/filter-column-v2';
import { FilterPanelV2Refine } from './filter/filter-panel-v2';
import { MapContainer } from './map-container';
import { PhoneMapBar } from './phone-map-bar';
import { ResultsSection } from './results-section';
import { ResultsViewToggle } from './results-view-toggle';

function useShellOffsetVars(ref: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const measure = () => {
      const shell = ref.current;
      if (!shell) return;
      const box = shell.getBoundingClientRect();
      const below =
        document.body.getBoundingClientRect().bottom -
        shell.parentElement!.getBoundingClientRect().bottom;
      shell.style.setProperty(
        '--shell-top',
        `${box.top + window.scrollY + headerShrink()}px`,
      );
      shell.style.setProperty('--shell-bottom', `${Math.max(below, 0)}px`);
      const header = document.getElementById(HEADER_ID);
      const stuck =
        header && getComputedStyle(header).position === 'sticky'
          ? header.offsetHeight
          : 0;
      shell.style.setProperty('--stuck-header', `${stuck}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    const headerModes = new MutationObserver(measure);
    headerModes.observe(document.documentElement, {
      attributeFilter: ['data-search-stuck'],
    });
    return () => {
      observer.disconnect();
      headerModes.disconnect();
    };
  }, [ref]);
}

const COMPACT_ROW = cn(
  'md:max-lg:fixed md:max-lg:inset-x-0 md:max-lg:top-0 md:max-lg:flex-row md:max-lg:items-start md:max-lg:shadow-md',
  'md:max-lg:animate-in md:max-lg:slide-in-from-top-4 md:max-lg:fade-in md:max-lg:[animation-duration:200ms] md:max-lg:motion-reduce:animate-none',
  'md:max-lg:[&_[data-slot=place-controls]:not([data-open])]:hidden',
);

type SearchPageShellV2Props = {
  aiSearchAlert?: string;
  cardLayout: SearchCardLayoutConfig;
  searchIntent?: SearchIntent;
  resultsHeader?: ReactNode;
  resultsFooter?: ReactNode;
};

export function SearchPageShellV2({
  aiSearchAlert,
  cardLayout,
  searchIntent,
  resultsHeader,
  resultsFooter,
}: SearchPageShellV2Props) {
  useUrlViewState();
  const wide = useBreakpoint(768);
  const split = useBreakpoint(1024);
  const { results } = useSearchResults();
  const hasFilterColumn = useHasFilterColumn();
  const view = useViewMode();
  const crisisShown = useCrisis().view !== 'none';
  const mapChosen = isMapShown({
    view: useAtomValue(resultsViewAtom),
    hasResults: results.length > 0,
    wide: split,
    crisisShown,
  });

  const phoneMap = mapChosen && !split;

  const [mapOpened, setMapOpened] = useState(false);
  if (mapChosen && !mapOpened) setMapOpened(true);

  const shellRef = useRef<HTMLDivElement>(null);
  useShellOffsetVars(shellRef);
  const rowRef = useRef<HTMLDivElement>(null);
  const fullRowHeight = useCompactToolbar(shellRef, rowRef);
  const compact = fullRowHeight !== undefined;
  const setToolbarHost = useSetAtom(toolbarHostAtom);
  const setLocationCardHost = useSetAtom(locationCardHostAtom);

  useEffect(() => {
    if (!phoneMap) return;
    const { style } = document.documentElement;
    style.overflow = 'hidden';
    document.documentElement.dataset.phoneMap = '';
    return () => {
      style.overflow = '';
      delete document.documentElement.dataset.phoneMap;
    };
  }, [phoneMap]);

  return (
    <MapControlsAreaContext value={shellRef}>
      <div
        ref={shellRef}
        className={cn(
          'group/view flex h-full w-full flex-col lg:h-[calc(100dvh-var(--shell-top,6.5rem)-var(--shell-bottom,0px)+var(--header-shrink,0px))] lg:min-h-96 lg:overflow-hidden',
          phoneMap
            ? 'fixed inset-0 z-40 h-dvh bg-white'
            : 'md:max-lg:relative md:max-lg:isolate md:max-lg:z-0',
        )}
        data-testid="search-shell"
        data-view={view}
      >
        {compact && !phoneMap && (
          <div style={{ height: fullRowHeight }} aria-hidden="true" />
        )}
        <div
          ref={rowRef}
          className={
            phoneMap
              ? 'hidden'
              : cn(
                  'max-md:contents md:z-30 md:flex md:items-start md:gap-2 md:border-b md:bg-white md:px-2.5 md:py-2 md:max-lg:sticky md:max-lg:top-[var(--stuck-header,0px)] md:max-lg:flex-col md:max-lg:items-stretch lg:relative print:hidden',
                  'max-md:[&_[data-slot=place-controls]:not([data-open]):not(:has([data-testid=typed-town-line]))]:hidden max-md:[&_[data-slot=place-controls]:not([data-open])_[data-testid=search-serving-sentence]]:hidden lg:[&_[data-slot=place-controls]]:hidden',
                  'group/toolbar',
                  compact && COMPACT_ROW,
                )
          }
          data-testid="search-toolbar-row"
          data-held-with-search
          data-sticky-top
          data-sticky-search={compact || undefined}
          data-compact={compact || undefined}
        >
          <FilterPanel
            searchIntent={searchIntent}
            refine={<FilterPanelV2Refine />}
            toolbar
          />
          {wide && (
            <div
              ref={setToolbarHost}
              className="min-w-0 flex-1 md:max-lg:group-data-compact/toolbar:flex-none lg:max-xl:flex-none"
            />
          )}
        </div>
        {phoneMap && <PhoneMapBar />}
        <div
          className={cn(
            'max-md:contents md:relative md:flex md:min-h-0 md:flex-1 md:[--filter-col:0px] group-data-[view=expert]/view:md:[--filter-col:16rem] [--list-width:min(50%,560px)] lg:max-xl:[--list-width:60%]',
            hasFilterColumn && 'min-[1400px]:md:[--filter-col:16rem]',
          )}
        >
          {split && (
            <div
              ref={setLocationCardHost}
              className="@container pointer-events-none absolute top-4 left-[calc(var(--filter-col)+var(--list-width)+1rem)] z-20 w-[calc(100%-var(--filter-col)-var(--list-width)-4.5rem)] *:pointer-events-auto print:hidden"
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
              'md:max-w-none lg:w-(--list-width) lg:max-w-none lg:shrink-0 xl:max-w-none print:w-full',
              mapChosen && 'max-lg:hidden',
            )}
          />
          {(split || mapOpened || mapChosen) && (
            <MapContainer
              phoneView={!split}
              className={mapChosen ? 'lg:w-1/2' : 'max-lg:hidden lg:w-1/2'}
            />
          )}
          {!crisisShown && <ResultsViewToggle />}
        </div>
      </div>
    </MapControlsAreaContext>
  );
}
