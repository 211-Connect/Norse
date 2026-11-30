'use client';

import {
  createContext,
  useContext,
  useMemo,
  type PropsWithChildren,
} from 'react';
import { useTranslation } from 'react-i18next';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import {
  SearchResultsProvider,
  useSearchResults,
} from '../context/search-results-context';
import { useV2Facets, useV2Search } from '../v2/use-v2-search';
import { cappedListTotal } from '../v2/v2-server-plan';
import { v2CallFailed, v2Results } from '../v2/v2-results';
import { ResultsEvents } from './results-events';
import { V2FailureProvider } from './v2-failure-context';

const IsV2Context = createContext(false);

export const useIsV2 = () => useContext(IsV2Context);

export function V2ResultsBridge({
  children,
  widgetId,
}: PropsWithChildren<{ widgetId?: string }>) {
  const base = useSearchResults();
  const {
    data,
    query,
    isError,
    failureCount,
    isFetching,
    isPlaceholderData,
    refetch,
  } = useV2Search();
  const { featureFlags, search } = useAppConfig();
  const facets = useV2Facets();
  const { i18n } = useTranslation();
  const v2 = useMemo(
    () => v2Results(data, base.results, i18n.language),
    [data, base.results, i18n.language],
  );

  const failed = v2CallFailed({
    v2On: featureFlags.enableV2Api,
    query,
    data,
    isError,
    failureCount,
  });

  const events = failed
    ? null
    : v2
      ? isPlaceholderData
        ? null
        : v2
      : query
        ? null
        : base;
  const failure = {
    failed,
    retry: () => void refetch(),
    retrying: isFetching,
  };
  return (
    <IsV2Context.Provider value={Boolean(v2)}>
      {events && (
        <ResultsEvents
          results={events.results}
          totalResults={events.totalResults}
          widgetId={widgetId}
        />
      )}
      <V2FailureProvider value={failure}>
        <SearchResultsProvider
          value={
            failed
              ? {
                  ...base,
                  results: [],
                  totalResults: 0,
                  isTotalCapped: false,
                  pinsQuery: null,
                }
              : {
                  ...base,
                  results: v2?.results ?? base.results,
                  ...(v2
                    ? cappedListTotal(
                        v2.totalResults,
                        search.showAllResultsOnMap,
                      )
                    : {
                        totalResults: base.totalResults,
                        isTotalCapped: base.isTotalCapped,
                      }),
                  filters: facets ?? base.filters,
                }
          }
        >
          {children}
        </SearchResultsProvider>
      </V2FailureProvider>
    </IsV2Context.Provider>
  );
}
