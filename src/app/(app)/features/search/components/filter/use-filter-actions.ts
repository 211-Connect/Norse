'use client';

import { useCallback, useMemo, useState } from 'react';

import { UNSTATED } from '@/app/(app)/features/search/intent';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import {
  filterView,
  type RequestedFilters,
  requestStillOpen,
} from './filter-request';
import { ActiveFilters } from './types';
import { useSearchResultsNavigation } from './use-search-results-navigation';

export function useFilterActions() {
  const v2 = useAppConfig().featureFlags.enableV2Api;
  const { isPending, searchParamsObject, updateSearch } =
    useSearchResultsNavigation();

  const urlFilters = useMemo(
    () => (searchParamsObject.filters ?? {}) as ActiveFilters,
    [searchParamsObject.filters],
  );
  const urlKey = JSON.stringify(urlFilters);
  const [requested, setRequested] = useState<RequestedFilters | null>(null);

  const open = requestStillOpen(requested, urlKey);
  if (open !== requested) setRequested(open);
  const { activeFilters, optionsLocked } = filterView({
    v2,
    open,
    urlFilters,
    isPending,
  });

  const applyFilters = useCallback(
    (newFilters?: ActiveFilters) => {
      setRequested({ onUrl: urlKey, filters: newFilters ?? {} });
      updateSearch((intent) => ({
        ...intent,
        filters: newFilters ? { stated: true, value: newFilters } : UNSTATED,
      }));
    },
    [updateSearch, urlKey],
  );

  const toggleFilter = useCallback(
    (key: string, value: string, checked: boolean) => {
      const current = Array.isArray(activeFilters[key])
        ? [...activeFilters[key]]
        : [];
      const next = checked
        ? [...new Set([...current, value])]
        : current.filter((v) => v !== value);

      applyFilters({
        ...activeFilters,
        [key]: next,
      });
    },
    [activeFilters, applyFilters],
  );

  return {
    isPending,
    isRequestPending: open !== null && JSON.stringify(open.filters) !== urlKey,
    activeFilters,
    optionsLocked,
    applyFilters,
    toggleFilter,
  };
}
