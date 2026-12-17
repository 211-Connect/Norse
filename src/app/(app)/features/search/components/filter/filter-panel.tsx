'use client';

import { useAtom } from 'jotai';
import { Filter } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useCallback, useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { MainSearchLayout } from '@/app/(app)/shared/components/search/main-search-layout/main-search-layout';
import { Button } from '@/app/(app)/shared/components/ui/button';
import { ScrollArea } from '@/app/(app)/shared/components/ui/scroll-area';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/app/(app)/shared/components/ui/sheet';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { cn } from '@/app/(app)/shared/lib/utils';
import { filtersOpenAtom } from '@/app/(app)/shared/store/results';
import type { SearchIntent } from '@/app/(app)/features/search/intent';
import type { LegacyAiClarifyState } from '@/app/(app)/features/search/intent';

import { useSearchResults } from '../../context/search-results-context';
import { AgeFilter } from './age-filter';
import { FilterPanelDistance } from './filter-panel-distance';
import { Filters } from './filters';
import { useFacetUiConfig } from './use-facet-ui-config';
import { useScrollOffset } from './use-scroll-offset';
import { useSearchResultsNavigation } from './use-search-results-navigation';

const FilterPanelV2EmergencyChips = dynamic(() =>
  import('./filter-panel-v2').then((m) => m.FilterPanelV2EmergencyChips),
);
const ResultsSortV2 = dynamic(() =>
  import('../results-sort-v2').then((m) => m.ResultsSortV2),
);
const FilterPanelV2Emergency = dynamic(() =>
  import('./filter-panel-v2').then((m) => m.FilterPanelV2Emergency),
);

type FilterPanelProps = {
  legacyAiClarifyState?: LegacyAiClarifyState;
  onLegacyAiClarifyAction: () => void;
  searchIntent?: SearchIntent;
  refine?: ReactNode;
  toolbar?: boolean;
};

export function FilterPanel({
  legacyAiClarifyState,
  onLegacyAiClarifyAction,
  searchIntent,
  refine,
  toolbar = false,
}: FilterPanelProps) {
  const { t } = useTranslation();
  const appConfig = useAppConfig();
  const v2 = appConfig.featureFlags.enableV2Api;
  const showAgeFilter = appConfig.featureFlags.showAgeFilter;
  const { filters } = useSearchResults();
  const [filtersOpen, setFiltersOpen] = useAtom(filtersOpenAtom);

  const filterKeys = useMemo(() => Object.keys(filters), [filters]);
  const hasFilterControls = filterKeys.length > 0 || showAgeFilter;

  const facetUiConfig = useFacetUiConfig(appConfig.search.facets);

  useScrollOffset();
  const { isPending, updateSearch } = useSearchResultsNavigation();

  const handleDistanceChange = useCallback(
    (distance: string) => {
      updateSearch((intent) => ({
        ...intent,
        distance: { stated: true, value: distance },
      }));
    },
    [updateSearch],
  );

  const distanceControl = (
    <FilterPanelDistance
      disabled={isPending}
      onValueChange={handleDistanceChange}
      className={v2 ? 'contents' : 'mt-3'}
      compact={v2}
    />
  );

  const renderFilters = useCallback(
    (idPrefix: string) =>
      filterKeys.length > 0 ? (
        <Filters
          idPrefix={idPrefix}
          filters={filters}
          filterKeys={filterKeys}
          facetUiConfig={facetUiConfig}
          collapsible={v2 && idPrefix === 'desktop'}
        />
      ) : null,
    [facetUiConfig, filterKeys, filters, v2],
  );

  const search = (
    <MainSearchLayout
      className="flex-1"
      inlineSearch={v2}
      locationAside={v2 ? distanceControl : undefined}
      searchAside={v2 ? <FilterPanelV2Emergency /> : undefined}
      searchFocusAside={v2 ? <FilterPanelV2EmergencyChips /> : undefined}
      legacyAiClarifyState={legacyAiClarifyState}
      onLegacyAiClarifyAction={onLegacyAiClarifyAction}
      searchIntent={searchIntent}
    />
  );

  const sheet = (content: ReactNode) => (
    <Sheet onOpenChange={setFiltersOpen} open={filtersOpen}>
      <SheetContent side="left" className="max-h-screen overflow-y-scroll">
        <SheetHeader>
          <SheetTitle className="sr-only">{t('filters', 'Filters')}</SheetTitle>
        </SheetHeader>
        <ScrollArea>{content}</ScrollArea>
      </SheetContent>
    </Sheet>
  );

  const ageFilter = showAgeFilter && <AgeFilter />;

  if (v2) {
    return (
      <div
        className="w-full self-start p-2.5 md:w-72 md:shrink-0 md:p-0 lg:w-96"
        id="filter-panel"
      >
        <div className="print:hidden">{search}</div>
        <div className="contents" data-testid="filter-scroll">
          {refine}
          {ageFilter && (
            <div className="mt-3 md:hidden print:hidden">{ageFilter}</div>
          )}
        </div>
        {toolbar
          ? sheet(
              <div className="flex flex-col gap-3 pt-2">
                <div className="md:hidden">
                  <ResultsSortV2 />
                </div>
                {ageFilter}
                {renderFilters('sheet')}
              </div>,
            )
          : hasFilterControls && sheet(renderFilters('sheet'))}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'w-full self-start p-2.5 md:overflow-auto lg:max-w-75 lg:pl-5 xl:max-w-85',
        appConfig.header?.position === 'sticky' && 'md:sticky md:top-26',
        appConfig.header?.position === 'sticky' &&
          appConfig.newLayout?.enabled &&
          'md:top-38',
      )}
      id="filter-panel"
    >
      <div className="flex items-center print:hidden">
        {search}
        <Button
          size="sm"
          variant="ghost"
          className={cn(
            hasFilterControls ? 'flex md:hidden' : 'hidden',
            'mt-1 gap-1 self-start',
          )}
          onClick={() => setFiltersOpen(true)}
        >
          <Filter className="size-4" />
          {t('search.filter', 'Filter')}
        </Button>
      </div>
      <div className="contents" data-testid="filter-scroll">
        {refine}
        {distanceControl}
        {ageFilter && <div className="mt-3 print:hidden">{ageFilter}</div>}
        {hasFilterControls && (
          <>
            <div className="hidden w-full md:block print:hidden">
              {renderFilters('desktop')}
            </div>
            {sheet(renderFilters('sheet'))}
          </>
        )}
      </div>
    </div>
  );
}
