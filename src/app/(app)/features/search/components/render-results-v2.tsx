'use client';

import { Check } from 'lucide-react';
import { Fragment, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@/app/(app)/shared/components/ui/badge';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { useSearchResults } from '../context/search-results-context';
import { SearchCardLayoutConfig } from '../types/card-layout-config';
import {
  groupByMatchedNeeds,
  isWeakMatch,
  locationNote,
  type NeedsGroup,
  useV2Search,
  useV2Url,
} from '../v2/use-v2-search';
import { searchPointOf } from '../utils/fold-miles';
import { CardLayoutRenderer } from './card-layout-renderer';
import { CrisisCard } from './emergency-box';
import { FoldLocations } from './fold-locations';
import { NoResultsCard } from './no-results-card';
import { ResultsPlaceStep } from './results-place-step';
import { V2ErrorCard } from './v2-error-card';
import { useV2Failure } from './v2-failure-context';
import {
  nearbyNote,
  needLabelsOf,
  v2ResultsPending,
  weakMatchText,
  weakNoteWithHits,
} from '../v2/v2-results';
import { isV2QueryTooLong } from '../v2/query-length';
import { useCrisis } from '../v2/use-crisis';
import {
  crisisPinsOf,
  EMERGENCY_QUESTION_ID,
  orderCrisisResults,
} from '../v2/v2-contract';

type RenderResultsV2Props = {
  cardLayout: SearchCardLayoutConfig;
};

const DIVIDER: Record<NeedsGroup, string | null> = {
  all: null,
  some: 'Services that match some of your needs',
  none: 'Other services that may help',
};

export function RenderResultsV2({ cardLayout }: RenderResultsV2Props) {
  const { t } = useTranslation('common');
  const { results: fetched, currentPage, region } = useSearchResults();
  const { data, placeBlocked, query } = useV2Search();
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
  const needLabels = useMemo(() => needLabelsOf(data), [data]);
  const needLabel = (code: string) => needLabels.get(code) ?? code;
  const { needs, params } = useV2Url();
  const { failed, retry, retrying } = useV2Failure();
  const appConfig = useAppConfig();
  const contactNumber = appConfig?.contact?.number;
  const noResultsText = appConfig?.search?.texts?.noResultsFallbackText;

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

  const weak = isWeakMatch(data) && needs.length === 0;
  const nearNote =
    pending || failed
      ? undefined
      : nearbyNote({
          nearby: data?.nearby,
          resultCount: results.length,
          page: currentPage,
        });
  const weakNote =
    pending || failed || currentPage !== 1
      ? undefined
      : weakNoteWithHits({
          weak,
          resultCount: results.length,
          contactNumber,
        });
  const noMatch =
    needsChecked &&
    currentPage === 1 &&
    groups.length > 0 &&
    groups.every((g) => g === 'none');

  const area = locationNote(data?.resolved_location);
  const searchPoint = region ? null : searchPointOf(params.get('coords'));

  const crisisCard = view === 'high' && (
    <CrisisCard
      questionId={emergencyQ?.id ?? EMERGENCY_QUESTION_ID}
      onNotCrisis={leave}
      locationStep={placeBlocked ? undefined : <ResultsPlaceStep />}
    />
  );

  if (placeBlocked) {
    return (
      <>
        {crisisCard}
        <ResultsPlaceStep />
      </>
    );
  }

  const firstOther = highlighted ? crisisIds.length : -1;

  return (
    <>
      {area && (
        <p
          role="status"
          className="text-muted-foreground text-sm"
          data-testid="resolved-location"
        >
          {area}
        </p>
      )}
      {crisisCard}
      {failed ? (
        <V2ErrorCard
          onRetry={retry}
          busy={retrying}
          tooLong={isV2QueryTooLong(params)}
        />
      ) : pending ? (
        <p
          role="status"
          className="text-muted-foreground text-sm"
          data-testid="v2-results-loading"
        >
          Loading results…
        </p>
      ) : (
        results.length === 0 && (
          <NoResultsCard
            text={
              weak ? weakMatchText(noResultsText, contactNumber) : undefined
            }
          />
        )
      )}
      {nearNote && (
        <p
          role="status"
          className="bg-muted rounded-lg border p-3 text-sm"
          data-testid="nearby-note"
        >
          {nearNote}
        </p>
      )}
      {weakNote && (
        <p
          role="status"
          className="bg-muted rounded-lg border p-3 text-sm"
          data-testid="weak-match-note"
        >
          {weakNote}
        </p>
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
      {results.map((result, i) => {
        const group = groups[i];
        const isCrisis = highlighted && i < crisisIds.length;
        const divider =
          i !== firstOther &&
          group &&
          i > 0 &&
          groups[i - 1] &&
          group !== groups[i - 1]
            ? DIVIDER[group]
            : null;
        const matched = (matchedById.get(result._id) ?? []).filter((code) =>
          needs.includes(code),
        );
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
            {divider && (
              <h3
                className="text-muted-foreground border-t pt-3 text-sm font-semibold"
                data-testid="needs-divider"
              >
                {divider}
              </h3>
            )}
            <CardLayoutRenderer
              result={result}
              layout={cardLayout}
              highlight={
                isCrisis
                  ? {
                      label: t('v2_crisis_support_label', 'Crisis support'),
                    }
                  : undefined
              }
              footer={
                <>
                  <FoldLocations
                    followers={result.followers}
                    searchPoint={searchPoint}
                    moreLocations={result.moreLocations}
                  />
                  {matched.length > 0 && (
                    <ul
                      aria-label="Matches your needs"
                      className="flex flex-wrap gap-1.5"
                      data-testid="matched-needs"
                    >
                      {matched.map((code) => (
                        <li key={code}>
                          <Badge
                            variant="default"
                            className="text-primary gap-1 rounded-full text-xs font-medium"
                          >
                            <Check className="size-3" aria-hidden="true" />
                            {needLabel(code)}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              }
            />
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
