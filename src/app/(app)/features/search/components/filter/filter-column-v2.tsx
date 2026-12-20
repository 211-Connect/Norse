'use client';

import { useMemo } from 'react';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { useSearchResults } from '../../context/search-results-context';
import { AgeFilter } from './age-filter';
import { Filters } from './filters';
import { useFacetUiConfig } from './use-facet-ui-config';

export function FilterColumnV2() {
  const appConfig = useAppConfig();
  const { filters } = useSearchResults();
  const filterKeys = useMemo(() => Object.keys(filters), [filters]);
  const facetUiConfig = useFacetUiConfig(appConfig.search.facets);
  const showAgeFilter = appConfig.featureFlags.showAgeFilter;
  if (filterKeys.length === 0 && !showAgeFilter) return null;
  return (
    <aside
      className="hidden w-64 shrink-0 overflow-y-auto border-r bg-white px-3 min-[1400px]:block print:hidden"
      data-testid="filter-column"
      aria-label="Filters"
    >
      {showAgeFilter && (
        <div className="pt-3">
          <AgeFilter />
        </div>
      )}
      {filterKeys.length > 0 && (
        <Filters
          idPrefix="desktop"
          filters={filters}
          filterKeys={filterKeys}
          facetUiConfig={facetUiConfig}
          collapsible
        />
      )}
    </aside>
  );
}
