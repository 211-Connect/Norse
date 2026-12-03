'use client';

import { Check } from 'lucide-react';
import { useAtomValue } from 'jotai';
import { Fragment, useMemo } from 'react';

import { Badge } from '@/app/(app)/shared/components/ui/badge';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { useSearchResults } from '../context/search-results-context';
import { SearchCardComponentId } from '../types/card-component-ids';
import { SearchCardLayoutConfig } from '../types/card-layout-config';
import {
  groupByMatchedNeeds,
  isWeakMatch,
  locationNote,
  type NeedsGroup,
  useV2Search,
  useV2Url,
  v2NavigatingAtom,
} from '../v2/use-v2-search';
import { matchedNeedsOf } from '../v2/card-needs';
import { CardLayoutRenderer } from './card-layout-renderer';
import { NoResultsCard } from './no-results-card';
import { ResultsPlaceStep } from './results-place-step';
import { V2ErrorCard } from './v2-error-card';
import { useV2Failure } from './v2-failure-context';
import {
  needLabelsOf,
  v2ResultsPending,
  v2ResultsRefreshing,
  weakMatchText,
} from '../v2/v2-results';
import { isV2QueryTooLong } from '../v2/query-length';

type RenderResultsV2Props = {
  cardLayout: SearchCardLayoutConfig;
};

function ResultsSkeleton() {
  const bar = 'rounded bg-gray-200 motion-safe:animate-pulse';
  return (
    <div
      role="status"
      aria-label="Loading results"
      className="flex flex-col gap-3"
      data-testid="results-skeleton"
    >
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          aria-hidden="true"
          className="flex flex-col gap-3 rounded-lg border bg-white p-4"
          data-testid="results-skeleton-card"
        >
          <div className={`${bar} h-5 w-2/3`} />
          <div className={`${bar} h-4 w-1/3`} />
          <div className={`${bar} h-4 w-full`} />
          <div className={`${bar} h-4 w-5/6`} />
        </div>
      ))}
    </div>
  );
}

const DIVIDER: Record<NeedsGroup, string | null> = {
  all: null,
  some: 'Services that match some of your needs',
  none: 'Other services that may help',
};

export function RenderResultsV2({ cardLayout }: RenderResultsV2Props) {
  const { results, currentPage } = useSearchResults();
  const { data, placeBlocked, query, isFetching, isPlaceholderData } =
    useV2Search();
  const navigating = useAtomValue(v2NavigatingAtom);
  const hasCategories = cardLayout.some(
    (item) => item.componentId === SearchCardComponentId.CATEGORIES,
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

  const refreshing = v2ResultsRefreshing({
    v2On: v2,
    query,
    failed,
    placeBlocked,
    navigating,
    isFetching,
    isPlaceholderData,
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
  const noMatch =
    needsChecked &&
    currentPage === 1 &&
    groups.length > 0 &&
    groups.every((g) => g === 'none');

  const area = locationNote(data?.resolved_location);

  if (placeBlocked) return <ResultsPlaceStep />;
  if (refreshing) return <ResultsSkeleton />;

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
        const divider =
          group && i > 0 && groups[i - 1] && group !== groups[i - 1]
            ? DIVIDER[group]
            : null;
        const matched = matchedNeedsOf(
          matchedById.get(result._id),
          needs,
          result.taxonomies,
          needLabel,
        );
        const card = (
          <>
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
              matchedNeeds={matched}
              footer={
                !hasCategories &&
                matched.length > 0 && (
                  <ul
                    aria-label="Matches your needs"
                    className="flex flex-wrap gap-1.5"
                    data-testid="matched-needs"
                  >
                    {matched.map((need) => (
                      <li key={need.code}>
                        <Badge
                          variant="default"
                          className="gap-1 rounded-full border-green-700/40 bg-green-100 text-xs font-medium text-green-900"
                        >
                          <Check className="size-3" aria-hidden="true" />
                          {need.label}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )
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
