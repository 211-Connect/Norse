'use client';

import { useAtomValue, useSetAtom } from 'jotai';
import { createContext, useContext, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import type { SearchResultsContextValue } from '../context/search-results-context';
import { listWithLoaded } from './loaded-pages';
import {
  needTabPickAtom,
  needTabsAtom,
  needTabsLoadingAtom,
  nextNeedTabs,
  NO_NEED_TABS,
  pickedNeedTab,
  searchWithoutTab,
  tabTotalAtom,
  visibleCardIdsAtom,
} from './need-tab-state';
import { tabNamesOf } from './need-tier1-names';
import { useCrisisView } from './use-crisis';
import { useLoadMorePages } from './use-loaded-pages';
import { useNeedLabels, useV2Url, useV2Search } from './use-v2-search';
import { isPartialAnswer } from './v2-answer-blocks';
import {
  ALL_RESULTS_TAB,
  apiTabHitsOf,
  defaultNeedTabOf,
  inNeedTab,
  needTabsFromApi,
  needTabsOf,
  resolveNeedTab,
  shownTotalOf,
  tabScopeOf,
} from './v2-contract';
import {
  crisisFirst,
  crisisResultsOf,
  NO_CRISIS_RESULTS,
  v2Results,
} from './v2-results';

const NO_RESULTS: SearchResultsContextValue['results'] = [];

export function useTabbedResultsOf({
  base,
  v2,
  failed,
}: {
  base: SearchResultsContextValue;
  v2: ReturnType<typeof v2Results>;
  failed: boolean;
}) {
  const { t, i18n } = useTranslation('page-search');
  const { data, isPlaceholderData, isFetching, refetch } = useV2Search();
  const { needs, params } = useV2Url();
  const { featureFlags, search, tenantId } = useAppConfig();
  const v2On = featureFlags?.enableV2Api === true;
  const { view } = useCrisisView();
  const { currentPage } = base;
  const crisis = useMemo(
    () =>
      v2 && !failed && view === 'high' && currentPage === 1
        ? crisisResultsOf(data, v2.results, i18n.language)
        : NO_CRISIS_RESULTS,
    [v2, failed, view, currentPage, data, i18n.language],
  );
  const crisisResults = {
    alwaysShown: crisis.alwaysShown,
    total: crisis.cards.length,
  };
  const highlighted = crisisResults.total > 0;

  const needLabels = useNeedLabels(data);
  const tabNames = useMemo(
    () => tabNamesOf(needLabels, data?.need_names, i18n.language),
    [needLabels, data, i18n.language],
  );
  const tabText = {
    all: t('need_tabs_all', { defaultValue: 'All results' }),
    every: t('need_tabs_every', { defaultValue: 'All needs' }),
  };
  const apiTabs = useMemo(
    () =>
      v2On && !highlighted
        ? needTabsFromApi(data?.need_tabs, needs, tabNames, tabText)
        : [],
    [v2On, highlighted, data, needs, tabNames, t],
  );
  const pick = useAtomValue(needTabPickAtom);
  const rawSearch = searchWithoutTab(params.toString());
  const pickedTab = pickedNeedTab(pick, rawSearch, params.get('need_tab'));
  const defaultTab = useMemo(() => {
    const firstPage = data?.search.hits.hits ?? [];
    const crisisIds = crisis.cards.map(({ _id }) => _id);
    return defaultNeedTabOf(
      firstPage.filter((hit) => !crisisIds.includes(hit._id)),
      needs,
      data?.need_tabs,
    );
  }, [data, crisis, needs]);
  const apiActiveTab = resolveNeedTab(apiTabs, pickedTab, defaultTab);
  const tabHits = useMemo(
    () =>
      apiTabs.length > 0 ? apiTabHitsOf(data?.need_tabs, apiActiveTab) : null,
    [apiTabs, data, apiActiveTab],
  );
  const tabResults = useMemo(
    () =>
      data && tabHits
        ? (v2Results(
            { ...data, search: { hits: { hits: tabHits } } },
            [],
            i18n.language,
          )?.results ?? null)
        : null,
    [data, tabHits, i18n.language],
  );

  const tabKey = tabResults && !isPlaceholderData ? apiActiveTab : null;
  const tabFirst = tabKey ? tabResults : null;
  const tabCount = apiTabs.find((tab) => tab.key === apiActiveTab)?.count;
  const loaded = useLoadMorePages({
    enabled: Boolean(v2) && !isPlaceholderData,
    params,
    currentPage,
    limit: search.resultsLimit,
    total: tabFirst ? (tabCount ?? 0) : (v2?.totalResults ?? 0),
    tenantId,
    language: i18n.language,
    firstResults: tabFirst ?? v2?.results ?? [],
    tab: tabKey ?? undefined,
    partial: isPartialAnswer(data),
    reloading: isFetching,
    reload: () => void refetch(),
  });
  const listedResults = useMemo(
    () =>
      v2
        ? crisisFirst(
            listWithLoaded(v2.results, tabFirst, loaded.extraResults),
            crisis,
          )
        : null,
    [v2, tabFirst, loaded.extraResults, crisis],
  );

  const fetched = failed ? NO_RESULTS : (listedResults ?? base.results);
  const shownTotal = v2 && data ? shownTotalOf(data) : base.totalResults;
  const totalResults = failed ? 0 : shownTotal;
  const results = useMemo(
    () => (tabResults ? [...tabResults, ...loaded.extraResults] : fetched),
    [tabResults, loaded.extraResults, fetched],
  );
  const matchedById = useMemo(
    () =>
      new Map(
        [
          ...(data?.search?.hits.hits ?? []),
          ...(data?.crisis_more ?? []),
          ...loaded.extraHits,
          ...(tabHits ?? []),
        ].map((hit) => [hit._id, hit.matched_needs]),
      ),
    [data, loaded.extraHits, tabHits],
  );
  const cardHits = useMemo(
    () =>
      results.map((result) => ({
        matched_needs: matchedById.get(result._id),
      })),
    [results, matchedById],
  );

  const tabs = useMemo(
    () =>
      apiTabs.length > 0
        ? apiTabs
        : v2On && (highlighted || !data?.need_tabs)
          ? needTabsOf(
              cardHits.slice(crisisResults.total),
              needs,
              tabNames,
              tabText,
              totalResults,
              crisisResults.total,
            )
          : [],
    [
      apiTabs,
      v2On,
      data,
      cardHits,
      highlighted,
      crisisResults.total,
      needs,
      tabNames,
      t,
      totalResults,
    ],
  );
  const activeTab = resolveNeedTab(tabs, pickedTab, defaultTab);
  const showsTabs = tabs.length > 0;
  const visibleIds = useMemo(
    () =>
      showsTabs && !tabResults
        ? new Set(
            results
              .filter(
                (_, i) =>
                  i < crisisResults.total ||
                  inNeedTab(cardHits[i], needs, activeTab),
              )
              .map((result) => result._id),
          )
        : null,
    [
      showsTabs,
      tabResults,
      results,
      crisisResults.total,
      cardHits,
      needs,
      activeTab,
    ],
  );
  const tabScope = useMemo(
    () =>
      tabScopeOf(
        results.map((result) => result._id),
        (id) => !visibleIds || visibleIds.has(id),
      ),
    [results, visibleIds],
  );
  const scopedTotal =
    showsTabs && activeTab !== ALL_RESULTS_TAB
      ? tabResults
        ? (tabs.find((tab) => tab.key === activeTab)?.count ?? tabScope.count)
        : tabScope.count
      : null;

  const tabsFailed = v2On && !highlighted && data?.need_tabs_failed === true;
  const setNeedTabs = useSetAtom(needTabsAtom);
  const setNeedTabsLoading = useSetAtom(needTabsLoadingAtom);
  const setVisibleIds = useSetAtom(visibleCardIdsAtom);
  const setTabTotal = useSetAtom(tabTotalAtom);
  useEffect(() => {
    setNeedTabsLoading(isPlaceholderData);
  }, [isPlaceholderData, setNeedTabsLoading]);
  useEffect(() => {
    setTabTotal(scopedTotal);
  }, [scopedTotal, setTabTotal]);
  useEffect(() => {
    setNeedTabs((previous) =>
      nextNeedTabs(
        previous,
        {
          tabs,
          active: activeTab,
          failed: tabsFailed,
          search: rawSearch,
        },
        isPlaceholderData,
      ),
    );
  }, [tabs, activeTab, tabsFailed, setNeedTabs, isPlaceholderData, rawSearch]);
  useEffect(() => {
    setVisibleIds(visibleIds);
  }, [visibleIds, setVisibleIds]);
  useEffect(
    () => () => {
      setNeedTabs(NO_NEED_TABS);
      setNeedTabsLoading(false);
      setVisibleIds(null);
      setTabTotal(null);
    },
    [setNeedTabs, setNeedTabsLoading, setVisibleIds, setTabTotal],
  );

  return {
    tabKey,
    loaded,
    listedResults,
    results,
    matchedById,
    cardHits,
    needLabels,
    crisisResults,
    totalResults,
    highlighted,
    tabs,
    activeTab,
    showsTabs,
    visibleIds,
    tabScope,
    scopedTotal,
  };
}

export const TabbedResultsContext = createContext<ReturnType<
  typeof useTabbedResultsOf
> | null>(null);

export const useTabbedResults = () => useContext(TabbedResultsContext)!;
