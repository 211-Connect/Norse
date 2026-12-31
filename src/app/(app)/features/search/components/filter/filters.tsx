'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useFlag } from '@/app/(app)/shared/hooks/use-flag';
import { cn } from '@/app/(app)/shared/lib/utils';

import { Button } from '@/app/(app)/shared/components/ui/button';
import { Separator } from '@/app/(app)/shared/components/ui/separator';

import { useSearchResults } from '../../context/search-results-context';
import { useWaitSkeleton } from '../../v2/results-loading';

import { FilterGroup } from './filter-group';
import { FiltersProps } from './types';
import { useFilterActions } from './use-filter-actions';

export function Filters({
  idPrefix,
  filters,
  filterKeys,
  facetUiConfig,
  collapsible,
}: FiltersProps) {
  const { t } = useTranslation();
  const v2 = useFlag('enableV2Api');
  const {
    isPending,
    isRequestPending,
    activeFilters,
    optionsLocked,
    applyFilters,
    toggleFilter,
  } = useFilterActions();
  const { isLoadingResults } = useSearchResults();
  const awaitingCounts = Boolean(v2 && (isRequestPending || isLoadingResults));
  const loading = useWaitSkeleton(awaitingCounts);
  const [clicked, setClicked] = useState<{ key: string; value: string }[]>([]);
  if (clicked.length > 0 && !awaitingCounts) setClicked([]);

  if (filterKeys.length === 0) return null;

  const hasActiveFilters = Object.values(activeFilters).some(
    (values) => values?.length > 0,
  );

  return (
    <div
      className={cn(
        // Clears the sheet's close button; the v1 desktop card has its own padding.
        (v2 || idPrefix === 'sheet') && 'py-5',
        collapsible && 'text-foreground/75 [&_label]:text-[13px]',
      )}
    >
      <div className="flex items-center justify-between">
        <h2 className={cn('font-bold', collapsible && 'text-sm')}>
          {t('filters', 'Filters')}
        </h2>
        <Button
          variant={v2 ? 'ghost' : 'link'}
          size="sm"
          className={cn(!v2 && 'px-0')}
          onClick={() => applyFilters()}
          disabled={isPending || (!v2 && !hasActiveFilters)}
        >
          {t('clear_filters', 'Clear filters')}
        </Button>
      </div>

      <Separator className={v2 ? 'mb-4' : 'mt-1 mb-3'} />

      <span role="status" className="sr-only">
        {loading &&
          t('search.loading_filters', {
            ns: 'common',
            defaultValue: 'Loading filters…',
          })}
      </span>

      <div
        aria-busy={loading}
        className={cn(
          'flex flex-col gap-4',
          !v2 && 'gap-3 divide-y [&>*:not(:last-child)]:pb-3',
        )}
      >
        {filterKeys.map((key) => (
          <FilterGroup
            key={key}
            idPrefix={idPrefix}
            facetKey={key}
            heading={filters[key].name}
            buckets={filters[key].buckets}
            excludedForKey={facetUiConfig.excludedValues.get(key)}
            currentFilters={activeFilters}
            disabled={optionsLocked}
            onToggle={(facetKey, value, checked) => {
              setClicked((before) => [...before, { key: facetKey, value }]);
              toggleFilter(facetKey, value, checked);
            }}
            loading={loading}
            readableValues={clicked
              .filter((click) => click.key === key)
              .map((click) => click.value)}
            sortMode={facetUiConfig.sortModes.get(key) ?? 'count'}
            customValueOrder={facetUiConfig.customValueOrders.get(key)}
            collapsible={collapsible}
            fullRows={!v2}
          />
        ))}
      </div>
    </div>
  );
}
