'use client';

import { useAtom } from 'jotai';
import { Filter } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { TAP_AREA_CLASS } from '@/app/(app)/shared/lib/tap-area';
import { cn } from '@/app/(app)/shared/lib/utils';
import { filtersOpenAtom } from '@/app/(app)/shared/store/results';

import { useSearchResults } from '../context/search-results-context';
import { useFilterActions } from './filter/use-filter-actions';

export function ToolbarFilterButton({
  labelled = false,
  filterOnly = false,
}: {
  labelled?: boolean;
  filterOnly?: boolean;
}) {
  const { t } = useTranslation();
  const { t: tSearch } = useTranslation('page-search');
  const appConfig = useAppConfig();
  const { filters } = useSearchResults();
  const { activeFilters } = useFilterActions();
  const [, setFiltersOpen] = useAtom(filtersOpenAtom);
  const hasFilterControls =
    Object.keys(filters).length > 0 || appConfig.featureFlags.showAgeFilter;
  if (!hasFilterControls && !labelled) return null;
  const activeCount = Object.values(activeFilters).flat().length;
  return (
    <Button
      variant="outline"
      size={labelled ? 'sm' : 'icon'}
      aria-label={labelled ? undefined : t('common:search.filter', 'Filter')}
      data-testid="toolbar-filter"
      className={cn(
        'shrink-0',
        labelled
          ? 'border-primary text-primary h-7 gap-1 rounded-full px-2.5 text-xs min-[1400px]:hidden group-data-[view=expert]/view:hidden'
          : 'md:hidden',
        TAP_AREA_CLASS,
        labelled && 'after:-inset-y-[9px]',
      )}
      onClick={() => setFiltersOpen(true)}
    >
      <Filter className="size-4" aria-hidden="true" />
      {labelled && (
        <span>
          {filterOnly
            ? t('common:search.filter', 'Filter')
            : tSearch('sort_and_filter', 'Sort and filter')}
          {activeCount > 0 && ` (${activeCount})`}
        </span>
      )}
    </Button>
  );
}
