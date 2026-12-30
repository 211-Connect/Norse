'use client';

import { useAtomValue } from 'jotai';
import {
  Fragment,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';

import { LabeledLine } from '@/app/(app)/features/resource/components/resource-components/labeled-line';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { useSearchResults } from '../context/search-results-context';
import { SearchCardLayoutConfig } from '../types/card-layout-config';
import {
  groupByMatchedNeeds,
  isWeakMatch,
  useV2Navigate,
  useV2Search,
  useV2Url,
} from '../v2/use-v2-search';
import { useDistanceOf } from '../hooks/useDistanceOf';
import { searchPointOf } from '../utils/fold-miles';
import { resultRank } from '../utils/result-rank';
import { CardLayoutRenderer } from './card-layout-renderer';
import { CrisisCard, HotlineNumbers } from './emergency-box';
import { emergencyLineHotlines } from '@/utils/emergency-hotlines';
import { SearchRefineQuestion } from './search-follow-up';
import { FoldLocations } from './fold-locations';
import { needTabSwitchingAtom } from '../v2/need-tab-state';
import {
  TabbedResultsContext,
  useTabbedResults,
  useTabbedResultsOf,
} from '../v2/use-tabbed-results';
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
  v2ResultsPending,
  nonCrisisCount,
  resultsNoteOf,
} from '../v2/v2-results';
import { isV2QueryTooLong } from '../v2/query-length';
import { resultsNavigationsAtom, useWaitSkeleton } from '../v2/results-loading';
import { organizationLine } from '../v2/v2-organization-line';
import { useCrisis } from '../v2/use-crisis';
import {
  EMERGENCY_QUESTION_ID,
  emptyShowsCrisisLines,
  hotlinesOf,
  needsNoMatchText,
  ALL_NEEDS_TAB,
} from '../v2/v2-contract';
import { isPartialAnswer } from '../v2/v2-answer-blocks';

type RenderResultsV2Props = {
  cardLayout: SearchCardLayoutConfig;
};

export function RenderResultsV2(props: RenderResultsV2Props) {
  return useContext(TabbedResultsContext) ? (
    <ResultsList {...props} />
  ) : (
    <OwnTabbedResults>
      <ResultsList {...props} />
    </OwnTabbedResults>
  );
}

function OwnTabbedResults({ children }: { children: ReactNode }) {
  const tabbed = useTabbedResultsOf({
    base: useSearchResults(),
    v2: null,
    failed: false,
  });
  return (
    <TabbedResultsContext.Provider value={tabbed}>
      {children}
    </TabbedResultsContext.Provider>
  );
}

function ResultsList({ cardLayout }: RenderResultsV2Props) {
  const { t, i18n } = useTranslation('common');
  const { t: tSearch } = useTranslation('page-search');
  const distanceOf = useDistanceOf();
  const {
    results: fetched,
    totalResults,
    currentPage,
    region,
  } = useSearchResults();
  const { data, placeBlocked, active, isPlaceholderData } = useV2Search();
  const { view, emergencyQ, leave } = useCrisis();
  const {
    results,
    matchedById,
    needLabels,
    crisisIds,
    highlighted,
    activeTab,
    showsTabs,
    visibleIds,
    tabScope,
    scopedTotal,
  } = useTabbedResults();
  const [moreOpen, setMoreOpen] = useState(false);
  const crisisMore = useMemo(
    () =>
      highlighted && currentPage === 1
        ? crisisMoreResults(data, i18n.language, crisisIds)
        : [],
    [highlighted, currentPage, data, i18n.language, crisisIds],
  );
  const appConfig = useAppConfig();
  const v2 = appConfig?.featureFlags?.enableV2Api === true;
  const { needs, params, crisis } = useV2Url();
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

  const groups = groupByMatchedNeeds(
    results.map((result) => ({ matched_needs: matchedById.get(result._id) })),
    needs,
  );

  const needsChecked = (data?.search?.hits.hits ?? []).some((hit) =>
    Array.isArray(hit.matched_needs),
  );

  const isCrisisAt = (i: number) => highlighted && i < crisisIds.length;

  const switching = useAtomValue(needTabSwitchingAtom);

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
          No services found {needsNoMatchText(needs, needLabels)}. These
          services match your search words.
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
