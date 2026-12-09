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

export function ToolbarFilterButton() {
  const { t } = useTranslation();
  const appConfig = useAppConfig();
  const { filters } = useSearchResults();
  const [, setFiltersOpen] = useAtom(filtersOpenAtom);
  const hasFilterControls =
    Object.keys(filters).length > 0 || appConfig.featureFlags.showAgeFilter;
  if (!hasFilterControls) return null;
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={t('search.filter', 'Filter')}
      data-testid="toolbar-filter"
      className={cn('shrink-0 md:hidden', TAP_AREA_CLASS)}
      onClick={() => setFiltersOpen(true)}
    >
      <Filter className="size-4" aria-hidden="true" />
    </Button>
  );
}
