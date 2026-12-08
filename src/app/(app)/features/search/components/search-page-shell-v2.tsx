'use client';

import { useAtomValue } from 'jotai';
import { type RefObject, useEffect, useRef } from 'react';

import type { SearchIntent } from '@/app/(app)/features/search/intent';
import type { LegacyAiClarifyState } from '@/app/(app)/features/search/intent';
import { SearchCardLayoutConfig } from '@/app/(app)/features/search/types/card-layout-config';
import { useBreakpoint } from '@/app/(app)/shared/hooks/use-breakpoint';
import { resultsViewAtom } from '@/app/(app)/shared/store/results';

import { useSearchResults } from '../context/search-results-context';
import { FilterPanel } from './filter/filter-panel';
import { MapContainer } from './map-container';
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
};

export function SearchPageShellV2({
  aiSearchAlert,
  cardLayout,
  hideSupplementaryContent,
  legacyAiClarifyState,
  onLegacyAiClarifyAction,
  searchIntent,
}: SearchPageShellV2Props) {
  const wide = useBreakpoint(768);
  const { results } = useSearchResults();
  const mapChosen =
    useAtomValue(resultsViewAtom) === 'map' && results.length > 0;

  const shellRef = useRef<HTMLDivElement>(null);
  useShellTop(shellRef);

  return (
    <div
      ref={shellRef}
      className="flex h-full w-full flex-col md:flex-row lg:h-[calc(100dvh-var(--shell-top,6.5rem)-var(--shell-bottom,0px))] lg:-mb-10 lg:min-h-96 lg:overflow-hidden"
      data-testid="search-shell"
    >
      <FilterPanel
        legacyAiClarifyState={legacyAiClarifyState}
        onLegacyAiClarifyAction={onLegacyAiClarifyAction}
        searchIntent={searchIntent}
      />
      {!hideSupplementaryContent && (
        <>
          <ResultsSection
            cardLayout={cardLayout}
            aiSearchAlert={aiSearchAlert}
            className={mapChosen ? 'max-md:hidden' : undefined}
          />
          {(wide || mapChosen) && (
            <MapContainer phoneView={mapChosen && !wide} />
          )}
          <ResultsViewToggle />
        </>
      )}
    </div>
  );
}
