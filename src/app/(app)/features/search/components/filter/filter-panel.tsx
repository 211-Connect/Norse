'use client';

import { useAtom } from 'jotai';
import { Filter } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useCallback, useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { focusFirstVisible } from '@/app/(app)/shared/lib/focus-control';

import { MainSearchLayout } from '@/app/(app)/shared/components/search/main-search-layout/main-search-layout';
import { Button } from '@/app/(app)/shared/components/ui/button';
import { CARD_SURFACE } from '@/app/(app)/shared/components/ui/card';
import { ScrollArea } from '@/app/(app)/shared/components/ui/scroll-area';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/app/(app)/shared/components/ui/sheet';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import {
  dropOverlayEntry,
  useCloseOnBack,
} from '@/app/(app)/shared/lib/overlay-history';
import { cn } from '@/app/(app)/shared/lib/utils';
import { filtersOpenAtom } from '@/app/(app)/shared/store/results';
import type { SearchIntent } from '@/app/(app)/features/search/intent';
import type { LegacyAiClarifyState } from '@/app/(app)/features/search/intent';

import { useSearchResults } from '../../context/search-results-context';
import { AgeFilter } from './age-filter';
import {
  FilterPanelDistance,
  useDistanceChange,
} from './filter-panel-distance';
import { Filters } from './filters';
import { useFacetUiConfig } from './use-facet-ui-config';
import { useScrollOffset } from './use-scroll-offset';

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
  onLegacyAiClarifyAction?: () => void;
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
  const closeFilters = useCallback(() => {
    setFiltersOpen(false);
    dropOverlayEntry();
  }, [setFiltersOpen]);
  useCloseOnBack(filtersOpen, closeFilters, useSearchParams()?.toString());

  const filterKeys = useMemo(() => Object.keys(filters), [filters]);
  const hasFilterControls = filterKeys.length > 0 || showAgeFilter;

  const facetUiConfig = useFacetUiConfig(appConfig.search.facets);

  useScrollOffset();
  const distanceChange = useDistanceChange();

  const distanceControl = (
    <FilterPanelDistance
      disabled={distanceChange.isPending}
      onValueChange={distanceChange.onValueChange}
      className={v2 ? 'contents' : undefined}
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
    <Sheet
      onOpenChange={(open) => (open ? setFiltersOpen(true) : closeFilters())}
      open={filtersOpen}
    >
      <SheetContent
        side="left"
        className="max-h-screen overflow-y-scroll"
        onCloseAutoFocus={(event) => {
          if (focusFirstVisible('[data-testid="toolbar-filter"]')) {
            event.preventDefault();
          }
        }}
      >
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
        className={cn(
          'w-full self-start p-2.5 md:w-72 md:shrink-0 md:p-0 lg:w-96 lg:transition-[width] lg:duration-200 lg:[interpolate-size:allow-keywords] xl:has-[#search-input:focus]:w-auto motion-reduce:transition-none',
          toolbar &&
            'md:max-lg:w-full md:max-lg:group-data-compact/toolbar:w-auto md:max-lg:group-data-compact/toolbar:min-w-48 md:max-lg:group-data-compact/toolbar:flex-1 md:max-lg:group-data-compact/toolbar:shrink lg:max-xl:w-auto lg:max-xl:min-w-48 lg:max-xl:flex-1 lg:max-xl:shrink',
        )}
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
          variant="outline"
          className={cn(
            hasFilterControls ? 'flex md:hidden' : 'hidden',
            'ml-2 h-10 gap-1.5 self-start',
          )}
          onClick={() => setFiltersOpen(true)}
        >
          <Filter className="size-4" />
          {t('search.filter', 'Filter')}
        </Button>
      </div>
      <div className="contents" data-testid="filter-scroll">
        {refine}
        <div
          className={cn(
            CARD_SURFACE,
            'mt-3 flex flex-col gap-2 p-3 empty:hidden print:hidden',
          )}
        >
          {distanceControl}
          {ageFilter}
        </div>
        {hasFilterControls && (
          <>
            {filterKeys.length > 0 && (
              <div
                className={cn(
                  CARD_SURFACE,
                  'mt-3 hidden w-full p-3 md:block print:hidden',
                )}
              >
                {renderFilters('desktop')}
              </div>
            )}
            {sheet(renderFilters('sheet'))}
          </>
        )}
      </div>
    </div>
  );
}
