'use client';

import { useAtomValue } from 'jotai';
import type { ReactNode } from 'react';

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
  const wide = useBreakpoint(768);
  const { results } = useSearchResults();
  const mapChosen =
    useAtomValue(resultsViewAtom) === 'map' && results.length > 0;

  return (
    <div className="flex h-full w-full flex-col md:flex-row">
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
            header={resultsHeader}
            footer={resultsFooter}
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
