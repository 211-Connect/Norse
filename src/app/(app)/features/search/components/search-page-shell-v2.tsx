'use client';

import { useAtomValue } from 'jotai';
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';

import { cn } from '@/app/(app)/shared/lib/utils';

import type { SearchIntent } from '@/app/(app)/features/search/intent';
import type { LegacyAiClarifyState } from '@/app/(app)/features/search/intent';
import { SearchCardLayoutConfig } from '@/app/(app)/features/search/types/card-layout-config';
import { useBreakpoint } from '@/app/(app)/shared/hooks/use-breakpoint';
import { resultsViewAtom } from '@/app/(app)/shared/store/results';

import { useSearchResults } from '../context/search-results-context';
import { useUrlViewState } from '../hooks/useUrlViewState';
import { FilterPanel } from './filter/filter-panel';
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
  const mapChosen =
    useAtomValue(resultsViewAtom) === 'map' && results.length > 0;

  const phoneMap = mapChosen && !wide;

  const [mapOpened, setMapOpened] = useState(false);
  if (mapChosen && !mapOpened) setMapOpened(true);

  const shellRef = useRef<HTMLDivElement>(null);
  useShellTop(shellRef);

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
        'flex h-full w-full flex-col md:flex-row lg:h-[calc(100dvh-var(--shell-top,6.5rem)-var(--shell-bottom,0px))] lg:min-h-96 lg:overflow-hidden',
        phoneMap && 'fixed inset-0 z-40 h-dvh bg-white',
      )}
      data-testid="search-shell"
    >
      <div className={phoneMap ? 'hidden' : 'contents'}>
        <FilterPanel
          legacyAiClarifyState={legacyAiClarifyState}
          onLegacyAiClarifyAction={onLegacyAiClarifyAction}
          searchIntent={searchIntent}
          refine={<FilterPanelV2Refine />}
        />
      </div>
      {phoneMap && <PhoneMapBar />}
      {!hideSupplementaryContent && (
        <>
          <ResultsSection
            cardLayout={cardLayout}
            aiSearchAlert={aiSearchAlert}
            header={resultsHeader}
            footer={resultsFooter}
            className={mapChosen ? 'max-md:hidden' : undefined}
          />
          {(wide || mapOpened || mapChosen) && (
            <MapContainer
              phoneView={!wide}
              className={mapChosen ? undefined : 'max-md:hidden'}
            />
          )}
          <ResultsViewToggle />
        </>
      )}
    </div>
  );
}
