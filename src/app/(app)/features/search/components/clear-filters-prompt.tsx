'use client';

import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';

import { useFilterActions } from './filter/use-filter-actions';

export function ClearFiltersPrompt() {
  const { t } = useTranslation();
  const { t: tSearch } = useTranslation('page-search');
  const { activeFilters, applyFilters, isPending } = useFilterActions();
  if (!Object.values(activeFilters).some((values) => values?.length > 0)) {
    return null;
  }
  return (
    <div
      className="flex flex-col items-center gap-2 border-b px-4 pb-4 text-center"
      data-testid="clear-filters-prompt"
    >
      <p className="font-semibold">
        {tSearch('no_results.try_clearing', {
          defaultValue: 'Try clearing filters to show more results',
        })}
      </p>
      <Button
        variant="outline"
        size="sm"
        disabled={isPending}
        onClick={() => applyFilters()}
      >
        {t('clear_filters', 'Clear filters')}
      </Button>
    </div>
  );
}
