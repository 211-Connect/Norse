'use client';

import { useAtomValue, useSetAtom } from 'jotai';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LabeledLine } from '@/app/(app)/features/resource/components/resource-components/labeled-line';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { useSearchResults } from '../context/search-results-context';
import { SearchCardLayoutConfig } from '../types/card-layout-config';
import {
  groupByMatchedNeeds,
  defaultNeedTabOf,
  inNeedTab,
  isWeakMatch,
  needTabsFromApi,
  needTabsOf,
  resolveNeedTab,
  tabScopeOf,
  useNeedLabels,
  useV2Navigate,
  useV2Search,
  useV2Url,
} from '../v2/use-v2-search';
import { milesFrom, searchPointOf } from '../utils/fold-miles';
import { resultRank } from '../utils/result-rank';
import { CardLayoutRenderer } from './card-layout-renderer';
import { CrisisCard, HotlineNumbers } from './emergency-box';
import { emergencyLineHotlines } from '@/utils/emergency-hotlines';
import { SearchRefineQuestion } from './search-follow-up';
import { FoldLocations } from './fold-locations';
import { NEED_TIER1_NAMES } from '../v2/need-tier1-names';
import {
  needTabPickAtom,
  needTabsAtom,
  needTabsLoadingAtom,
  nextNeedTabs,
  pickedNeedTab,
  NO_NEED_TABS,
  tabTotalAtom,
  needTabSwitchingAtom,
  searchWithoutTab,
  visibleCardIdsAtom,
} from '../v2/need-tab-state';
import { ClearFiltersPrompt } from './clear-filters-prompt';
import { NoResultsCard } from './no-results-card';
import { OrganizationLineView } from './organization-line';
import { ResultsNoteView } from './results-note';
import { SpellingLine } from './spelling-line';
import { ResultsPlaceStep, useAskedPlaceWrite } from './results-place-step';
import { ResultsSkeleton } from './results-skeleton';
import { V2ErrorCard } from './v2-error-card';
import { useV2Failure } from './v2-failure-context';
import {
  crisisMoreResults,
  helpsWithItems,
  v2Results,
  v2ResultsPending,
  nonCrisisCount,
  resultsNoteOf,
} from '../v2/v2-results';
import { isV2QueryTooLong } from '../v2/query-length';
import { resultsNavigationsAtom, useWaitSkeleton } from '../v2/results-loading';
import { organizationLine } from '../v2/v2-organization-line';
import { useCrisis } from '../v2/use-crisis';
import { useLoadedPages } from '../v2/use-loaded-pages';
import {
  crisisPinsOf,
  EMERGENCY_QUESTION_ID,
  emptyShowsCrisisLines,
  hotlinesOf,
  noMatchedNeeds,
  orderCrisisResults,
  ALL_NEEDS_TAB,
  ALL_RESULTS_TAB,
  apiTabHitsOf,
} from '../v2/v2-contract';
import { isPartialAnswer } from '../v2/v2-answer-blocks';

type RenderResultsV2Props = {
  cardLayout: SearchCardLayoutConfig;
};

export function RenderResultsV2({ cardLayout }: RenderResultsV2Props) {
  const { t, i18n } = useTranslation('common');
  const { t: tSearch } = useTranslation('page-search');
  const {
    results: fetched,
    totalResults,
    currentPage,
    region,
  } = useSearchResults();
  const { data, placeBlocked, active, isPlaceholderData } = useV2Search();
  const { view, emergencyQ, leave } = useCrisis();
  const crisisIds = useMemo(
    () =>
      view === 'high'
        ? crisisPinsOf(currentPage === 1 ? (data?.search.hits.hits ?? []) : [])
        : [],
    [view, currentPage, data],
  );
  const highlighted = view === 'high' && crisisIds.length > 0;
  const [moreOpen, setMoreOpen] = useState(false);
  const crisisMore = useMemo(
    () =>
      highlighted && currentPage === 1
        ? crisisMoreResults(data, i18n.language, crisisIds)
        : [],
    [highlighted, currentPage, data, i18n.language, crisisIds],
  );
  const { extraHits, extraResults } = useLoadedPages();
  const appConfig = useAppConfig();
  const v2 = appConfig?.featureFlags?.enableV2Api === true;
  const needLabels = useNeedLabels(data);
  const { needs, params, crisis } = useV2Url();
  const tabNames = useMemo(
    () => new Map([...needLabels, ...NEED_TIER1_NAMES]),
    [needLabels],
  );
  const tabText = {
    all: tSearch('need_tabs_all', { defaultValue: 'All results' }),
    every: tSearch('need_tabs_every', { defaultValue: 'All needs' }),
  };
  const apiTabs = useMemo(
    () =>
      v2 && !highlighted
        ? needTabsFromApi(data?.need_tabs, needs, tabNames, tabText)
        : [],
    [v2, highlighted, data, needs, tabNames, tSearch],
  );
  const tabsFailed = v2 && !highlighted && data?.need_tabs_failed === true;
  const pick = useAtomValue(needTabPickAtom);
  const atomSearch = searchWithoutTab(params.toString());
  const pickedTab = pickedNeedTab(pick, atomSearch, params.get('need_tab'));
  const defaultTab = useMemo(() => {
    const firstPage = data?.search.hits.hits ?? [];
    return defaultNeedTabOf(
      firstPage.filter((hit) => !crisisIds.includes(hit._id)),
      needs,
      data?.need_tabs,
    );
  }, [data, crisisIds, needs]);
  const apiActiveTab = resolveNeedTab(apiTabs, pickedTab, defaultTab);
  const apiTabHits = useMemo(
    () =>
      apiTabs.length > 0 ? apiTabHitsOf(data?.need_tabs, apiActiveTab) : null,
    [apiTabs, data, apiActiveTab],
  );
  const apiTabResults = useMemo(
    () =>
      data && apiTabHits
        ? (v2Results(
            { ...data, search: { hits: { hits: apiTabHits } } },
            [],
            i18n.language,
          )?.results ?? null)
        : null,
    [data, apiTabHits, i18n.language],
  );
  const results = useMemo(
    () =>
      apiTabResults
        ? [...apiTabResults, ...extraResults]
        : orderCrisisResults(fetched, crisisIds, highlighted ? 'high' : 'none'),
    [apiTabResults, extraResults, fetched, crisisIds, highlighted],
  );
  const { failed, retry, retrying } = useV2Failure();
  const navigating = useAtomValue(resultsNavigationsAtom) > 0;
  const contactNumber = appConfig?.contact?.number;
  const pageSize = appConfig?.search?.resultsLimit ?? results.length;
  const { write } = useV2Navigate();
  const asksPlaceInCrisis = view === 'high' && !region && !params.get('coords');
  const markQuestionUsed = useAskedPlaceWrite(
    placeBlocked || asksPlaceInCrisis,
  );
  const pastLastPage =
    totalResults > 0 && fetched.length === 0 && Boolean(params.get('page'));
  useEffect(() => {
    if (pastLastPage) write({}, 'replace');
  }, [pastLastPage]);

  const pending = v2ResultsPending({
    active,
    data,
    failed,
    placeBlocked,
  });
  const staleSkeleton = useWaitSkeleton(
    !failed && !pending && (isPlaceholderData || navigating),
  );

  const matchedById = useMemo(
    () =>
      new Map(
        [
          ...(data?.search?.hits.hits ?? []),
          ...extraHits,
          ...(apiTabHits ?? []),
        ].map((hit) => [hit._id, hit.matched_needs]),
      ),
    [data, extraHits, apiTabHits],
  );
  const groups = groupByMatchedNeeds(
    results.map((result) => ({ matched_needs: matchedById.get(result._id) })),
    needs,
  );

  const needsChecked = (data?.search?.hits.hits ?? []).some((hit) =>
    Array.isArray(hit.matched_needs),
  );

  const cardHits = useMemo(
    () =>
      results.map((result) => ({
        matched_needs: matchedById.get(result._id),
      })),
    [results, matchedById],
  );
  const isCrisisAt = (i: number) => highlighted && i < crisisIds.length;

  const tabs = useMemo(
    () =>
      apiTabs.length > 0
        ? apiTabs
        : v2 && (highlighted || !data?.need_tabs)
          ? needTabsOf(
              cardHits.filter((_, i) => !(highlighted && i < crisisIds.length)),
              needs,
              tabNames,
              tabText,
              totalResults,
            )
          : [],
    [
      apiTabs,
      v2,
      data,
      cardHits,
      highlighted,
      crisisIds,
      needs,
      tabNames,
      tSearch,
      totalResults,
    ],
  );
  const activeTab = resolveNeedTab(tabs, pickedTab, defaultTab);
  const switching = useAtomValue(needTabSwitchingAtom);
  const setNeedTabs = useSetAtom(needTabsAtom);
  const setNeedTabsLoading = useSetAtom(needTabsLoadingAtom);
  useEffect(() => {
    setNeedTabsLoading(isPlaceholderData);
    return () => setNeedTabsLoading(false);
  }, [isPlaceholderData, setNeedTabsLoading]);
  const setVisibleIds = useSetAtom(visibleCardIdsAtom);
  const showsTabs = tabs.length > 0;

  const visibleIds = useMemo(
    () =>
      showsTabs && !apiTabResults
        ? new Set(
            results
              .filter(
                (_, i) =>
                  (highlighted && i < crisisIds.length) ||
                  inNeedTab(cardHits[i], needs, activeTab),
              )
              .map((result) => result._id),
          )
        : null,
    [
      showsTabs,
      apiTabResults,
      results,
      highlighted,
      crisisIds,
      cardHits,
      needs,
      activeTab,
    ],
  );

  const setTabTotal = useSetAtom(tabTotalAtom);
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
      ? apiTabResults
        ? (tabs.find((t) => t.key === activeTab)?.count ?? tabScope.count)
        : tabScope.count
      : null;
  useEffect(() => {
    setTabTotal(scopedTotal);
    return () => setTabTotal(null);
  }, [scopedTotal, setTabTotal]);
  useEffect(() => {
    setNeedTabs((previous) =>
      nextNeedTabs(
        previous,
        {
          tabs,
          active: activeTab,
          holdsOwnHits: apiTabResults !== null,
          failed: tabsFailed,
          search: atomSearch,
        },
        isPlaceholderData,
      ),
    );
  }, [
    tabs,
    activeTab,
    apiTabResults,
    tabsFailed,
    setNeedTabs,
    isPlaceholderData,
    atomSearch,
  ]);
  useEffect(() => {
    setVisibleIds(visibleIds);
  }, [visibleIds, setVisibleIds]);
  useEffect(
    () => () => {
      setNeedTabs(NO_NEED_TABS);
      setVisibleIds(null);
    },
    [setNeedTabs, setVisibleIds],
  );

  const weak = isWeakMatch(data) && needs.length === 0;
  const noMatch =
    needsChecked &&
    currentPage === 1 &&
    groups.length > 0 &&
    groups.every((g) => g === 'none');

  const savedPlace = params.get('location');
  const note = resultsNoteOf(data, {
    weak,
    resultCount: results.length,
    matchCount: nonCrisisCount(results, data?.search.hits.hits ?? []),
    page: currentPage,
    contactNumber,
    loading: failed,
  });
  const orgLine = organizationLine(isPlaceholderData ? null : data, params);
  const tenantHotlines = appConfig?.search?.hotlines;
  const showsCrisisLines = emptyShowsCrisisLines(
    view,
    results.length,
    failed,
    crisis,
    weak,
  );
  const searchPoint = region ? null : searchPointOf(params.get('coords'));

  const crisisCard = (
    <>
      {view === 'high' && (
        <CrisisCard
          questionId={emergencyQ?.id ?? EMERGENCY_QUESTION_ID}
          onNotCrisis={leave}
          locationStep={
            !placeBlocked && asksPlaceInCrisis ? (
              <ResultsPlaceStep onUse={markQuestionUsed} />
            ) : undefined
          }
        />
      )}
      <SearchRefineQuestion slot="above" />
    </>
  );

  if (placeBlocked) {
    return (
      <>
        {crisisCard}
        <ResultsPlaceStep onUse={markQuestionUsed} />
      </>
    );
  }

  if (!failed && (pending || staleSkeleton)) {
    return (
      <>
        {crisisCard}
        <ResultsSkeleton />
      </>
    );
  }

  const firstOther = highlighted ? crisisIds.length : -1;
  const distanceOf = (result: (typeof results)[number]) => {
    const miles = milesFrom(searchPoint, result);
    return miles === undefined
      ? undefined
      : tSearch('fold_miles', {
          miles: miles.toFixed(1),
          defaultValue: '{{miles}} mi',
        });
  };

  return (
    <>
      {crisisCard}
      {failed ? (
        <V2ErrorCard
          onRetry={retry}
          busy={retrying}
          tooLong={isV2QueryTooLong(params)}
        />
      ) : (
        results.length === 0 &&
        (showsCrisisLines ? (
          <HotlineNumbers
            soft
            hotlines={emergencyLineHotlines(
              tenantHotlines,
              hotlinesOf(emergencyQ),
            )}
          />
        ) : (
          <NoResultsCard
            prompt={<ClearFiltersPrompt />}
            listIncomplete={isPartialAnswer(data)}
          />
        ))
      )}
      {data?.corrected_query && !isPlaceholderData && (
        <SpellingLine
          corrected={data.corrected_query}
          typed={params.get('query') ?? ''}
          onChange={write}
        />
      )}
      {note && (
        <ResultsNoteView note={note} savedPlace={savedPlace} onChange={write} />
      )}
      {orgLine && <OrganizationLineView line={orgLine} onChange={write} />}
      {noMatch && (
        <p
          role="status"
          className="bg-muted rounded-lg border p-3 text-sm"
          data-testid="needs-no-match"
        >
          {noMatchedNeeds(needs, needLabels, i18n.language)
            ? t('ui.no_match_needs', {
                defaultValue:
                  'No services found for {{needs}}. These services match your search words.',
                needs: noMatchedNeeds(needs, needLabels, i18n.language),
              })
            : t(
                'ui.no_match_answers',
                'No services found for your answers. These services match your search words.',
              )}
        </p>
      )}
      {showsTabs &&
        !switching &&
        activeTab === ALL_NEEDS_TAB &&
        tabScope.count === 0 && (
          <p
            role="status"
            className="bg-muted rounded-lg border p-3 text-sm"
            data-testid="every-tab-empty"
          >
            {tSearch('need_tabs_every_empty', {
              defaultValue:
                'No service matches all your needs. See the other tabs.',
            })}
          </p>
        )}
      {showsTabs && switching && <ResultsSkeleton />}
      {results.map((result, i) => {
        const group = groups[i];
        const isCrisis = isCrisisAt(i);
        if (switching && showsTabs) return null;
        if (!isCrisis && visibleIds && !visibleIds.has(result._id)) {
          return null;
        }
        const helpsWith = showsTabs
          ? []
          : helpsWithItems(matchedById.get(result._id), needs, needLabels);
        const card = (
          <>
            {highlighted && i === 0 && (
              <h3
                className="text-sm font-semibold text-red-700"
                data-testid="crisis-near-you"
              >
                {t('v2_crisis_near_you', 'Crisis support near you')}
              </h3>
            )}
            {i === firstOther && (
              <h3
                className="text-muted-foreground border-t pt-3 text-sm font-semibold"
                data-testid="crisis-more-results"
              >
                {t('v2_crisis_more_results', 'More results')}
              </h3>
            )}
            <FoldLocations
              followers={result.followers}
              address={result.address}
              searchPoint={searchPoint}
            >
              {(foldToggle) => (
                <CardLayoutRenderer
                  result={result}
                  layout={cardLayout}
                  distance={distanceOf(result)}
                  compact={v2}
                  rank={
                    v2
                      ? scopedTotal !== null
                        ? (tabScope.rankOf.get(result._id) ??
                          resultRank(currentPage, pageSize, i))
                        : resultRank(currentPage, pageSize, i)
                      : undefined
                  }
                  highlight={
                    isCrisis
                      ? {
                          label: t('v2_crisis_support_label', 'Crisis support'),
                        }
                      : undefined
                  }
                  footer={
                    <>
                      {foldToggle}
                      {helpsWith.length > 0 && (
                        <LabeledLine
                          label={t('v2_helps_with', 'Helps with:')}
                          items={helpsWith}
                          testId="matched-needs"
                        />
                      )}
                    </>
                  }
                />
              )}
            </FoldLocations>
          </>
        );

        const crisisMoreToggle = (
          <button
            type="button"
            aria-expanded={moreOpen}
            data-testid="crisis-more-toggle"
            className="text-sm font-semibold text-red-700 underline"
            onClick={() => setMoreOpen((open) => !open)}
          >
            {moreOpen
              ? t('v2_crisis_show_fewer', 'Show fewer')
              : t('v2_crisis_show_more', 'Show more crisis lines ({{count}})', {
                  count: crisisMore.length,
                })}
          </button>
        );

        const crisisMoreBlock = highlighted &&
          i === crisisIds.length - 1 &&
          crisisMore.length > 0 && (
            <div
              data-testid="crisis-more-lines"
              className="flex flex-col gap-3"
            >
              {!moreOpen && crisisMoreToggle}
              {moreOpen &&
                crisisMore.map((line) => (
                  <CardLayoutRenderer
                    key={line._id}
                    result={line}
                    layout={cardLayout}
                    distance={distanceOf(line)}
                    highlight={{
                      label: t('v2_crisis_support_label', 'Crisis support'),
                    }}
                  />
                ))}
              {moreOpen && crisisMoreToggle}
            </div>
          );

        return v2 ? (
          <div
            key={result._id}
            className="contents"
            data-search-result
            data-needs-group={group ?? undefined}
          >
            {card}
            {crisisMoreBlock}
          </div>
        ) : (
          <Fragment key={result._id}>
            {card}
            {crisisMoreBlock}
          </Fragment>
        );
      })}
    </>
  );
}
