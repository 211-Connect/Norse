'use client';

import dynamic from 'next/dynamic';
import { useCallback, useState } from 'react';

import type { SearchIntent } from '@/app/(app)/features/search/intent';
import { SearchCardLayoutConfig } from '@/app/(app)/features/search/types/card-layout-config';
import type { LegacyAiClarifyState } from '@/app/(app)/features/search/intent';
import { useFlag } from '@/app/(app)/shared/hooks/use-flag';

import { FilterPanel } from './filter/filter-panel';
import { MapContainer } from './map-container';
import { ResultsSection } from './results-section';

const SearchPageShellV2 = dynamic(() =>
  import('./search-page-shell-v2').then((m) => m.SearchPageShellV2),
);

type SearchPageShellProps = {
  aiSearchAlert?: string;
  cardLayout: SearchCardLayoutConfig;
  legacyAiClarifyState?: LegacyAiClarifyState;
  /** The lifted intent: the plain data the client's resolver starts from. */
  searchIntent?: SearchIntent;
};

export function SearchPageShell({
  aiSearchAlert,
  cardLayout,
  legacyAiClarifyState,
  searchIntent,
}: SearchPageShellProps) {
  const [hideSupplementaryContent, setHideSupplementaryContent] = useState(
    Boolean(legacyAiClarifyState?.autoOpenDialog),
  );

  const handleLegacyDialogClose = useCallback(() => {
    setHideSupplementaryContent(false);
  }, []);

  const v2 = useFlag('enableV2Api');

  if (v2) {
    return (
      <SearchPageShellV2
        aiSearchAlert={aiSearchAlert}
        cardLayout={cardLayout}
        hideSupplementaryContent={hideSupplementaryContent}
        legacyAiClarifyState={legacyAiClarifyState}
        onLegacyAiClarifyAction={handleLegacyDialogClose}
        searchIntent={searchIntent}
      />
    );
  }

  return (
    <div className="flex h-full w-full flex-col md:flex-row">
      <FilterPanel
        legacyAiClarifyState={legacyAiClarifyState}
        onLegacyAiClarifyAction={handleLegacyDialogClose}
        searchIntent={searchIntent}
      />
      {!hideSupplementaryContent && (
        <>
          <ResultsSection
            cardLayout={cardLayout}
            aiSearchAlert={aiSearchAlert}
          />
          <MapContainer />
        </>
      )}
    </div>
  );
}
