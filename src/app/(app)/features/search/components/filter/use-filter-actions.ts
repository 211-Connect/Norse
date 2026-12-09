'use client';

import { useCallback, useMemo, useState } from 'react';

import { UNSTATED } from '@/app/(app)/features/search/intent';

import { ActiveFilters } from './types';
import { useSearchResultsNavigation } from './use-search-results-navigation';

type RequestedFilters = { onUrl: string; filters: ActiveFilters };

export function useFilterActions() {
  const { isPending, searchParamsObject, updateSearch } =
    useSearchResultsNavigation();

  const urlFilters = useMemo(
    () => (searchParamsObject.filters ?? {}) as ActiveFilters,
    [searchParamsObject.filters],
  );
  const urlKey = JSON.stringify(urlFilters);
  const [requested, setRequested] = useState<RequestedFilters | null>(null);

  const activeFilters =
    requested?.onUrl === urlKey ? requested.filters : urlFilters;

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
    activeFilters,
    applyFilters,
    toggleFilter,
  };
}
