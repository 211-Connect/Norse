'use client';

import { useAtomValue } from 'jotai';
import { useSearchParams } from 'next/navigation';
import {
  createContext,
  useContext,
  useMemo,
  type PropsWithChildren,
} from 'react';
import { useTranslation } from 'react-i18next';

import { getSortOption } from '@/app/(app)/shared/utils/getSortOption';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import {
  SearchResultsProvider,
  useSearchResults,
} from '../context/search-results-context';
import {
  apiTabCountOf,
  needTabPickAtom,
  needTabsAtom,
  ownHitsTabOf,
  pickedNeedTab,
  searchWithoutTab,
} from '../v2/need-tab-state';
import { useV2Url, useV2Facets, useV2Search } from '../v2/use-v2-search';
import {
  apiTabHitsOf,
  emergencyQuestionOf,
  type V2Response,
} from '../v2/v2-contract';
import { searchResponsePins, v2PinsPageQuery } from '../v2/v2-pins';
import { cappedListTotal } from '../v2/v2-server-plan';
import { v2CallFailed, v2Results } from '../v2/v2-results';
import { listWithLoaded } from '../v2/loaded-pages';
import { LoadedPagesContext, useLoadMorePages } from '../v2/use-loaded-pages';
import { v2PageCap } from '../v2/v2-server-plan';
import { ResultsEvents } from './results-events';
import { V2FailureProvider } from './v2-failure-context';

const areaFromWords = (data: V2Response | null | undefined) =>
  data?.location_used?.source === 'query'
    ? data.location_used.region?.id
    : undefined;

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
    placeBlocked,
    refetch,
  } = useV2Search();
  const { featureFlags, search, tenantId } = useAppConfig();
  const params = useSearchParams()!;
  const facets = useV2Facets();
  const { i18n } = useTranslation();
  const v2 = useMemo(
    () => v2Results(data, base.results, i18n.language),
    [data, base.results, i18n.language],
  );

  const capped = v2
    ? cappedListTotal(v2.totalResults, search.showAllResultsOnMap)
    : null;
  const tabState = useAtomValue(needTabsAtom);
  const pick = useAtomValue(needTabPickAtom);
  const { params: v2Params } = useV2Url();
  const tabSearch = searchWithoutTab(v2Params.toString());
  const pickedTab = pickedNeedTab(pick, tabSearch, params.get('need_tab'));
  const apiTabKey = ownHitsTabOf(tabState, tabSearch, pickedTab);
  const apiTabCount = apiTabCountOf(tabState, tabSearch, pickedTab);
  const apiTabFirst = useMemo(() => {
    const hits = apiTabKey ? apiTabHitsOf(data?.need_tabs, apiTabKey) : null;
    return data && hits
      ? (v2Results({ ...data, search: { hits: { hits } } }, [], i18n.language)
          ?.results ?? [])
      : null;
  }, [apiTabKey, data, i18n.language]);
  const loaded = useLoadMorePages({
    enabled: Boolean(v2) && !isPlaceholderData,
    params,
    currentPage: base.currentPage,
    limit: search.resultsLimit,
    total: apiTabFirst ? (apiTabCount ?? 0) : (capped?.totalResults ?? 0),
    cap: v2PageCap(search, search.resultsLimit),
    tenantId,
    language: i18n.language,
    firstResults: apiTabFirst ?? v2?.results ?? [],
    tab: apiTabFirst ? (apiTabKey ?? undefined) : undefined,
  });

  const listedResults = useMemo(
    () =>
      v2 ? listWithLoaded(v2.results, apiTabFirst, loaded.extraResults) : null,
    [v2, apiTabFirst, loaded.extraResults],
  );

  const region = areaFromWords(data) ?? base.region;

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
  const v2PinsQuery = placeBlocked
    ? null
    : v2PinsPageQuery(params, {
        query,
        tenantId,
        locale: i18n.language,
        showAllResultsOnMap: search.showAllResultsOnMap,
      });
  const failure = {
    failed,
    retry: () => void refetch(),
    retrying: isFetching,
  };
  return (
    <IsV2Context.Provider value={Boolean(query)}>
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
                    Boolean(query) &&
                    !placeBlocked &&
                    (isPlaceholderData || (!data && !isError)),
                  region,
                  ...(query && {
                    sort: getSortOption(
                      params.get('sort'),
                      base.coordinates,
                      false,
                      true,
                      region,
                    ),
                  }),
                  results: listedResults ?? base.results,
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
                  pinsQuery: query ? v2PinsQuery : base.pinsQuery,
                  ...(query && {
                    pins: isPlaceholderData
                      ? undefined
                      : searchResponsePins(data),
                  }),
                }
          }
        >
          <LoadedPagesContext.Provider value={loaded}>
            {children}
          </LoadedPagesContext.Provider>
        </SearchResultsProvider>
      </V2FailureProvider>
    </IsV2Context.Provider>
  );
}
