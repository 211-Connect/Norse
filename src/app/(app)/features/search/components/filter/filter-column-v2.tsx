'use client';

import { useSetAtom } from 'jotai';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { useViewMode } from '@/app/(app)/shared/context/view-mode-provider';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { useSearchResults } from '../../context/search-results-context';
import { columnPlaceHostAtom } from '../../v2/desktop-slots';
import { ResultsSortV2 } from '../results-sort-v2';
import { AgeFilter } from './age-filter';
import {
  FilterPanelDistance,
  useDistanceChange,
} from './filter-panel-distance';
import { Filters } from './filters';
import { useFacetUiConfig } from './use-facet-ui-config';

export function useHasFilterColumn() {
  const { featureFlags } = useAppConfig();
  const { filters } = useSearchResults();
  return Object.keys(filters).length > 0 || Boolean(featureFlags.showAgeFilter);
}

export function FilterColumnV2() {
  const { t } = useTranslation('page-search');
  const appConfig = useAppConfig();
  const { filters } = useSearchResults();
  const filterKeys = useMemo(() => Object.keys(filters), [filters]);
  const facetUiConfig = useFacetUiConfig(appConfig.search.facets);
  const showAgeFilter = appConfig.featureFlags.showAgeFilter;
  const hasFilterColumn = useHasFilterColumn();
  const expert = useViewMode() === 'expert';
  const setPlaceHost = useSetAtom(columnPlaceHostAtom);
  const distanceChange = useDistanceChange();
  if (!hasFilterColumn && !expert) return null;
  return (
    <aside
      className="hidden w-64 shrink-0 overflow-y-auto border-r bg-white px-3 min-[1400px]:block group-data-[view=expert]/view:block print:hidden!"
      data-testid="filter-column"
      aria-label={t('filters')}
    >
      {expert && (
        <div className="flex flex-col gap-3 pt-3">
          <div ref={setPlaceHost} />
          <FilterPanelDistance
            idSuffix="-column"
            disabled={distanceChange.isPending}
            onValueChange={distanceChange.onValueChange}
          />
          <ResultsSortV2 asList />
        </div>
      )}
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
