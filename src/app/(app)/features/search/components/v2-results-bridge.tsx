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

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import {
  type SearchResultsData,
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
  shownTotalOf,
  type V2Response,
  ALL_RESULTS_TAB,
} from '../v2/v2-contract';
import { isPartialAnswer } from '../v2/v2-answer-blocks';
import { searchResponsePins, v2PinsPageQuery } from '../v2/v2-pins';
import { useCrisisView } from '../v2/use-crisis';
import {
  crisisFirst,
  crisisLinesOf,
  NO_CRISIS_LINES,
  v2CallFailed,
  v2Results,
} from '../v2/v2-results';
import { typedAddressOf } from '../v2/v2-typed-town';
import { listWithLoaded } from '../v2/loaded-pages';
import { LoadedPagesContext, useLoadMorePages } from '../v2/use-loaded-pages';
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
  const { search, tenantId } = useAppConfig();
  const params = useSearchParams()!;
  const { i18n } = useTranslation();
  const v2 = useMemo(
    () => v2Results(data, base.results, i18n.language),
    [data, base.results, i18n.language],
  );

  const tabState = useAtomValue(needTabsAtom);
  const pick = useAtomValue(needTabPickAtom);
  const { params: v2Params } = useV2Url();
  const tabSearch = searchWithoutTab(v2Params.toString());
  const pickedTab = pickedNeedTab(pick, tabSearch, params.get('need_tab'));
  const apiTabKey = ownHitsTabOf(tabState, tabSearch, pickedTab);
  const apiTabCount = apiTabCountOf(tabState, tabSearch, pickedTab);
  const facets = useV2Facets(apiTabKey);
  const apiTabFirst = useMemo(() => {
    const hits = apiTabKey ? apiTabHitsOf(data?.need_tabs, apiTabKey) : null;
    return data && hits
      ? (v2Results({ ...data, search: { hits: { hits } } }, [], i18n.language)
          ?.results ?? [])
      : null;
  }, [apiTabKey, data, i18n.language]);
  const loaded = useLoadMorePages({
    enabled: Boolean(v2) && !isPlaceholderData,
    params: v2Params,
    currentPage: base.currentPage,
    limit: search.resultsLimit,
    total: apiTabFirst ? (apiTabCount ?? 0) : (v2?.totalResults ?? 0),
    tenantId,
    language: i18n.language,
    firstResults: apiTabFirst ?? v2?.results ?? [],
    tab: apiTabFirst ? (apiTabKey ?? undefined) : undefined,
    partial: isPartialAnswer(data),
    reloading: isFetching,
    reload: () => void refetch(),
  });

  const { view } = useCrisisView();
  const crisis = useMemo(
    () =>
      v2 && view === 'high' && base.currentPage === 1
        ? crisisLinesOf(data, v2.results, i18n.language)
        : NO_CRISIS_LINES,
    [v2, view, base.currentPage, data, i18n.language],
  );
  const listedResults = useMemo(
    () =>
      v2
        ? crisisFirst(
            listWithLoaded(v2.results, apiTabFirst, loaded.extraResults),
            crisis,
          )
        : null,
    [v2, apiTabFirst, loaded.extraResults, crisis],
  );

  const failed = v2CallFailed({
    active,
    data,
    isError,
    failureCount,
  });

  const events = failed
    ? null
    : v2
      ? isPlaceholderData || placeBlocked
        ? null
        : v2
      : active
        ? null
        : base;
  const pinsTab =
    apiTabKey && apiTabKey !== ALL_RESULTS_TAB ? apiTabKey : undefined;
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
                  crisisLines: {
                    pinned: crisis.pinned,
                    all: crisis.lines.length,
                  },
                  totalResults:
                    v2 && data ? shownTotalOf(data) : base.totalResults,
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
            {children}
          </LoadedPagesContext.Provider>
        </SearchResultsProvider>
      </V2FailureProvider>
    </IsV2Context.Provider>
  );
}
