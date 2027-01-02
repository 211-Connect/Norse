'use client';

import { useSearchParams } from 'next/navigation';
import {
  createContext,
  useContext,
  useMemo,
  type PropsWithChildren,
} from 'react';
import { useTranslation } from 'react-i18next';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import {
  type SearchResultsData,
  SearchResultsProvider,
  useSearchResults,
} from '../context/search-results-context';
import { useV2Facets, useV2Search } from '../v2/use-v2-search';
import {
  emergencyQuestionOf,
  type V2Response,
  ALL_RESULTS_TAB,
} from '../v2/v2-contract';
import { searchResponsePins, v2PinsPageQuery } from '../v2/v2-pins';
import { v2CallFailed, v2Results } from '../v2/v2-results';
import { typedAddressOf } from '../v2/v2-typed-town';
import { LoadedPagesContext } from '../v2/use-loaded-pages';
import {
  TabbedResultsContext,
  useTabbedResultsOf,
} from '../v2/use-tabbed-results';
import { ResultsEvents } from './results-events';
import { V2FailureProvider } from './v2-failure-context';

const areaFromWords = (data: V2Response | null | undefined) =>
  data?.location_used?.source === 'query'
    ? data.location_used.region?.id
    : undefined;

const placeFromWords = (
  data: V2Response | null | undefined,
  base: Pick<SearchResultsData, 'region'>,
  defaultRadius: unknown,
): Partial<SearchResultsData> => {
  const typedAddress = typedAddressOf(data, defaultRadius);
  return typedAddress
    ? {
        typedAddress,
        region: null,
        coordinates: typedAddress.point,
        pointMiles: typedAddress.miles,
      }
    : { region: areaFromWords(data) ?? base.region };
};

const IsV2Context = createContext(false);

export const useIsV2 = () => useContext(IsV2Context);

export function V2ResultsBridge({
  children,
  widgetId,
}: PropsWithChildren<{ widgetId?: string }>) {
  const base = useSearchResults();
  const {
    data,
    active,
    isError,
    failureCount,
    isFetching,
    isPlaceholderData,
    placeBlocked,
    refetch,
  } = useV2Search();
  const { tenantId, search } = useAppConfig();
  const params = useSearchParams()!;
  const { i18n } = useTranslation();
  const v2 = useMemo(
    () => v2Results(data, base.results, i18n.language),
    [data, base.results, i18n.language],
  );

  const failed = v2CallFailed({
    active,
    data,
    isError,
    failureCount,
  });
  const tabbed = useTabbedResultsOf({ base, v2, failed });
  const { tabKey, listedResults, loaded } = tabbed;
  const facets = useV2Facets(tabKey);

  const events = failed
    ? null
    : v2
      ? isPlaceholderData || placeBlocked
        ? null
        : v2
      : active
        ? null
        : base;
  const pinsTab = tabKey && tabKey !== ALL_RESULTS_TAB ? tabKey : undefined;
  const v2PinsQuery = placeBlocked
    ? null
    : v2PinsPageQuery(params, {
        active,
        tenantId,
        locale: i18n.language,
        tab: pinsTab,
      });
  const failure = {
    failed,
    retry: () => void refetch(),
    retrying: isFetching,
  };
  return (
    <IsV2Context.Provider value={active}>
      {events && (
        <ResultsEvents
          results={events.results}
          totalResults={events.totalResults}
          widgetId={widgetId}
          crisis={
            Boolean(emergencyQuestionOf(data)) || Boolean(params.get('urgency'))
          }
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
                  isLoadingResults:
                    active &&
                    !placeBlocked &&
                    (isPlaceholderData || (!data && !isError)),
                  ...placeFromWords(data, base, search.defaultRadius),
                  results: listedResults ?? base.results,
                  totalResults: tabbed.totalResults,
                  isTotalCapped: v2 ? false : base.isTotalCapped,
                  filters: facets ?? base.filters,
                  pinsQuery: active ? v2PinsQuery : base.pinsQuery,
                  ...(active && {
                    pins:
                      isPlaceholderData || pinsTab
                        ? undefined
                        : searchResponsePins(data),
                  }),
                }
          }
        >
          <LoadedPagesContext.Provider value={loaded}>
            <TabbedResultsContext.Provider value={tabbed}>
              {children}
            </TabbedResultsContext.Provider>
          </LoadedPagesContext.Provider>
        </SearchResultsProvider>
      </V2FailureProvider>
    </IsV2Context.Provider>
  );
}
