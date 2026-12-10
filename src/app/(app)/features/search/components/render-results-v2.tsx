'use client';

import { useAtomValue, useSetAtom } from 'jotai';
import { Fragment, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { LabeledLine } from '@/app/(app)/features/resource/components/resource-components/labeled-line';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { useSearchResults } from '../context/search-results-context';
import { SearchCardLayoutConfig } from '../types/card-layout-config';
import {
  groupByMatchedNeeds,
  inNeedTab,
  isWeakMatch,
  needTabsOf,
  resolveNeedTab,
  useNeedLabels,
  useV2Navigate,
  useV2Search,
  useV2Url,
} from '../v2/use-v2-search';
import { milesFrom, searchPointOf } from '../utils/fold-miles';
import { resultRank } from '../utils/result-rank';
import { CardLayoutRenderer } from './card-layout-renderer';
import { CrisisCard } from './emergency-box';
import { SearchRefineQuestion } from './search-follow-up';
import { FoldLocations } from './fold-locations';
import { NEED_TIER1_NAMES } from '../v2/need-tier1-names';
import { NeedTabs } from './need-tabs';
import {
  needTabPickAtom,
  needTabsAtom,
  needTabSwitchingAtom,
  searchWithoutTab,
  useSelectNeedTab,
  visibleCardIdsAtom,
} from '../v2/need-tab-state';
import { NoResultsCard } from './no-results-card';
import { ResultsNoteView } from './results-note';
import { ResultsPlaceStep } from './results-place-step';
import { ResultsSkeleton } from './results-skeleton';
import { V2ErrorCard } from './v2-error-card';
import { useV2Failure } from './v2-failure-context';
import {
  helpsWithItems,
  v2ResultsPending,
  resultsNoteOf,
} from '../v2/v2-results';
import { isV2QueryTooLong } from '../v2/query-length';
import { resultsNavigationsAtom } from '../v2/results-loading';
import { useCrisis } from '../v2/use-crisis';
import {
  crisisPinsOf,
  EMERGENCY_QUESTION_ID,
  orderCrisisResults,
} from '../v2/v2-contract';

type RenderResultsV2Props = {
  cardLayout: SearchCardLayoutConfig;
};

export function RenderResultsV2({ cardLayout }: RenderResultsV2Props) {
  const { t } = useTranslation('common');
  const { t: tSearch } = useTranslation('page-search');
  const {
    results: fetched,
    totalResults,
    currentPage,
    region,
  } = useSearchResults();
  const { data, placeBlocked, query, isPlaceholderData } = useV2Search();
  const { view, left, emergencyQ, leave } = useCrisis();
  const crisisIds = useMemo(
    () =>
      view === 'high' || left
        ? crisisPinsOf(currentPage === 1 ? (data?.search.hits.hits ?? []) : [])
        : [],
    [view, left, currentPage, data],
  );
  const highlighted = view === 'high' && crisisIds.length > 0;
  const results = useMemo(
    () =>
      orderCrisisResults(
        fetched,
        crisisIds,
        highlighted ? 'high' : left ? 'left' : 'none',
      ),
    [fetched, crisisIds, highlighted, left],
  );
  const needLabels = useNeedLabels(data);
  const needLabel = (code: string) => needLabels.get(code) ?? code;
  const { needs, params } = useV2Url();
  const { failed, retry, retrying } = useV2Failure();
  const navigating = useAtomValue(resultsNavigationsAtom) > 0;
  const appConfig = useAppConfig();
  const contactNumber = appConfig?.contact?.number;
  const pageSize = appConfig?.search?.resultsLimit ?? results.length;
  const { write } = useV2Navigate();
  const pastLastPage =
    totalResults > 0 && fetched.length === 0 && Boolean(params.get('page'));
  useEffect(() => {
    if (pastLastPage) write({}, 'replace');
  }, [pastLastPage]);

  const v2 = appConfig?.featureFlags?.enableV2Api === true;
  const pending = v2ResultsPending({
    v2On: v2,
    query,
    data,
    failed,
    placeBlocked,
  });

  const matchedById = useMemo(
    () =>
      new Map(
        (data?.search?.hits.hits ?? []).map((hit) => [
          hit._id,
          hit.matched_needs,
        ]),
      ),
    [data],
  );
  const groups = groupByMatchedNeeds(
    results.map((result) => ({ matched_needs: matchedById.get(result._id) })),
    needs,
  );

  const needsChecked = (data?.search?.hits.hits ?? []).some((hit) =>
    Array.isArray(hit.matched_needs),
  );

  const tabNames = useMemo(
    () => new Map([...needLabels, ...NEED_TIER1_NAMES]),
    [needLabels],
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
      v2
        ? needTabsOf(
            cardHits.filter((_, i) => !(highlighted && i < crisisIds.length)),
            needs,
            tabNames,
            {
              all: tSearch('need_tabs_all', { defaultValue: 'All results' }),
              every: tSearch('need_tabs_every', {
                defaultValue: 'Matches all needs',
              }),
              helps: (name) =>
                tSearch('need_tabs_helps', {
                  name,
                  defaultValue: 'Helps with {{name}}',
                  interpolation: { escapeValue: false },
                }),
            },
          )
        : [],
    [v2, cardHits, highlighted, crisisIds, needs, tabNames, tSearch],
  );
  const pick = useAtomValue(needTabPickAtom);
  const urlSearch = searchWithoutTab(params.toString());
  const pickedTab =
    pick && pick.search === urlSearch ? pick.key : params.get('need_tab');
  const activeTab = resolveNeedTab(tabs, pickedTab);
  const selectTab = useSelectNeedTab();
  const switching = useAtomValue(needTabSwitchingAtom);
  const setNeedTabs = useSetAtom(needTabsAtom);
  const setVisibleIds = useSetAtom(visibleCardIdsAtom);
  const showsTabs = tabs.length > 0;

  const visibleIds = useMemo(
    () =>
      showsTabs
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
    [showsTabs, results, highlighted, crisisIds, cardHits, needs, activeTab],
  );

  useEffect(() => {
    setNeedTabs({ tabs, active: activeTab });
  }, [tabs, activeTab, setNeedTabs]);
  useEffect(() => {
    setVisibleIds(visibleIds);
  }, [visibleIds, setVisibleIds]);
  useEffect(
    () => () => {
      setNeedTabs({ tabs: [], active: 'all' });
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
    page: currentPage,
    contactNumber,
    loading: failed,
  });
  const searchPoint = region ? null : searchPointOf(params.get('coords'));

  const crisisCard = view === 'high' && (
    <>
      <CrisisCard
        questionId={emergencyQ?.id ?? EMERGENCY_QUESTION_ID}
        onNotCrisis={leave}
        locationStep={
          placeBlocked || region || params.get('coords') ? undefined : (
            <ResultsPlaceStep />
          )
        }
      />
      <SearchRefineQuestion inCrisisCard />
    </>
  );

  if (placeBlocked) {
    return (
      <>
        {crisisCard}
        <ResultsPlaceStep />
      </>
    );
  }

  if (!failed && (pending || isPlaceholderData || navigating)) {
    return (
      <>
        {crisisCard}
        <ResultsSkeleton />
      </>
    );
  }

  const tabRanks = new Map<string, number>();
  let tabRank = 0;
  for (const result of results) {
    if (visibleIds?.has(result._id)) tabRanks.set(result._id, ++tabRank);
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
        results.length === 0 && <NoResultsCard />
      )}
      {note && (
        <ResultsNoteView note={note} savedPlace={savedPlace} onChange={write} />
      )}
      {noMatch && (
        <p
          role="status"
          className="bg-muted rounded-lg border p-3 text-sm"
          data-testid="needs-no-match"
        >
          No services found for {needs.map(needLabel).join(' or ')}. These
          services match your search words.
        </p>
      )}
      {showsTabs && (
        <div className="md:hidden">
          <NeedTabs tabs={tabs} active={activeTab} onSelect={selectTab} />
        </div>
      )}
      {showsTabs && switching && <ResultsSkeleton />}
      {showsTabs && !switching && visibleIds?.size === 0 && (
        <p
          role="status"
          className="bg-muted rounded-lg border p-3 text-sm"
          data-testid="need-tab-empty"
        >
          {tSearch('need_tabs_empty', {
            defaultValue: 'No services match all of these needs.',
          })}
        </p>
      )}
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
                  rank={
                    !v2
                      ? undefined
                      : activeTab !== 'all' && tabRanks.has(result._id)
                        ? tabRanks.get(result._id)
                        : resultRank(currentPage, pageSize, i)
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

        return v2 ? (
          <div
            key={result._id}
            className="contents"
            data-search-result
            data-needs-group={group ?? undefined}
          >
            {card}
          </div>
        ) : (
          <Fragment key={result._id}>{card}</Fragment>
        );
      })}
    </>
  );
}
