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
import { useV2Search } from '../v2/use-v2-search';
import { v2CallFailed, v2Results } from '../v2/v2-results';
import { ResultsEvents } from './results-events';
import { V2FailureProvider } from './v2-failure-context';

const IsV2Context = createContext(false);

/**
 * True while the page shows `/v2/search` results. v1 tenants and a v2 engine that is off get false,
 * so a v2 difference in a shared v1 component sits behind this and v1 stays as it was.
 */
export const useIsV2 = () => useContext(IsV2Context);

/**
 * Prototype (Lucas 2026-11-18, 3A): swaps the server-rendered v1 cards for the `/v2/search` ones once the
 * v2 answer is here, so region and area scope the list as they scope the pins. Before that, and when v2 is
 * off, the v1 values pass through unchanged.
 */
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
  const { featureFlags } = useAppConfig();
  const { i18n } = useTranslation();
  const v2 = useMemo(
    () => v2Results(data, base.results, i18n.language),
    [data, base.results, i18n.language],
  );
  // A failed call is an error state, never the v1 cards: no results, no total, no pins.
  const failed = v2CallFailed({
    v2On: featureFlags.enableV2Api,
    query,
    data,
    isError,
    failureCount,
  });
  // No query means no v2 call will come: the server's v1 results are what the person sees.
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
      {/* The search and zero-results events use what the person sees: one per v2 answer, never the
          interim v1 base, the previous answer kept while the next loads, or a failed call. */}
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
                  totalResults: v2?.totalResults ?? base.totalResults,
                }
          }
        >
          {children}
        </SearchResultsProvider>
      </V2FailureProvider>
    </IsV2Context.Provider>
  );
}
