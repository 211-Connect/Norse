'use client';

import { type ReactNode, useMemo } from 'react';

import { Badge } from '@/app/(app)/shared/components/ui/badge';
import {
  type ListingAnalytics,
  ListingAnalyticsProvider,
} from '@/app/(app)/shared/context/listing-analytics-context';
import { Card, CardContent } from '@/app/(app)/shared/components/ui/card';
import { Separator } from '@/app/(app)/shared/components/ui/separator';
import { cn } from '@/app/(app)/shared/lib/utils';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { ResultType } from '@/app/(app)/shared/store/results';
import { cleanSeparators } from '@/app/(app)/shared/utils/layout-utils';

import { useOptionalSearchResults } from '../context/search-results-context';
import { useMapCardLink } from '../hooks/useMapCardLink';
import { SearchCardComponentId } from '../types/card-component-ids';
import { SearchCardLayoutConfig } from '../types/card-layout-config';
import {
  getSearchCardComponentById,
  shouldSearchCardComponentRender,
} from './card-component-registry';
import { useCardClickToggle } from '../hooks/useCardClickToggle';
import { useCardHasMore, useCardOpen } from '../hooks/useCardOpen';
import { CardDetails } from './card-details';
import { CompactCardContext } from './search-card-components/compact-card-context';

/**
 * The card's search and position for its AnalyticsV2 clicks: the results page's `searchId` and the
 * card's 1-based position on that page, as in `nav-from` (useResultNavFromClick). Without a searchId
 * (v2 search, for now) the clicks carry neither. `null` outside search results (a favourites card): the
 * contract has no placement for it, so it records nothing.
 */
function useCardListingAnalytics(resultKey: string): ListingAnalytics | null {
  const searchResults = useOptionalSearchResults();
  const searchId = searchResults?.searchId;
  const results = searchResults?.results;
  const onResults = searchResults !== null;
  return useMemo(() => {
    if (!onResults) return null;
    const index = searchId
      ? (results?.findIndex((item) => item._id === resultKey) ?? -1)
      : -1;
    return {
      placement: 'search_card',
      searchId,
      rank: index >= 0 ? index + 1 : null,
    };
  }, [onResults, searchId, results, resultKey]);
}

interface CardLayoutRendererProps {
  layout: SearchCardLayoutConfig;
  result: ResultType;
  footer?: ReactNode;
  highlight?: { label: string };
  distance?: string;
  rank?: number;
  compact?: boolean;
  inOverlay?: boolean;
}

const withoutSeparatorsBeforeActions = (items: SearchCardLayoutConfig) =>
  items.filter(
    (item, index) =>
      item.componentId !== SearchCardComponentId.SEPARATOR ||
      items
        .slice(index + 1)
        .find((next) => next.componentId !== SearchCardComponentId.SEPARATOR)
        ?.componentId !== SearchCardComponentId.ACTION_BUTTONS,
  );

export function CardLayoutRenderer({
  layout,
  result,
  footer,
  highlight,
  distance,
  rank,
  compact,
  inOverlay,
}: CardLayoutRendererProps) {
  const appConfig = useAppConfig();
  const mapLink = useMapCardLink(result._id);
  const openOnClick = useCardClickToggle(result._id);
  const hasMore = useCardHasMore(result._id);
  const [isOpen] = useCardOpen(result._id);
  const listingAnalytics = useCardListingAnalytics(result._id);

  if (!layout || layout.length === 0) {
    return null;
  }

  const visibleItems = layout.filter((item) =>
    shouldSearchCardComponentRender(item.componentId, result, appConfig, {
      compact,
    }),
  );
  const itemsToRender = compact
    ? withoutSeparatorsBeforeActions(visibleItems)
    : visibleItems;

  const showsAddress = itemsToRender.some(
    (item) => item.componentId === SearchCardComponentId.ADDRESS,
  );
  const distanceFor = (componentId: string) =>
    compact &&
    showsAddress &&
    componentId === SearchCardComponentId.ACTION_BUTTONS
      ? undefined
      : distance;

  const allRenderedComponents = itemsToRender.map((item, itemIndex) => {
    const Component = getSearchCardComponentById(item.componentId);
    if (!Component) {
      console.warn(`Component not found for ID: ${item.componentId}`);
      return null;
    }

    const isSeparator = item.componentId === SearchCardComponentId.SEPARATOR;
    return {
      element: (
        <div
          key={
            isSeparator
              ? `separator-${itemIndex}`
              : `item-${item.componentId}-${itemIndex}`
          }
          data-component-id={item.componentId}
        >
          <Component
            result={result}
            customAttribute={item.customAttribute}
            distance={distanceFor(item.componentId)}
            rank={rank}
          />
        </div>
      ),
      isSeparator,
    };
  });

  const withoutNulls = allRenderedComponents.filter(
    (item): item is NonNullable<typeof item> => item !== null,
  );

  const cleanedComponents = cleanSeparators(withoutNulls);

  const renderedComponents = cleanedComponents.map((item) => item.element);

  if (renderedComponents.length === 0) {
    return null;
  }

  return (
    <ListingAnalyticsProvider value={listingAnalytics}>
      <CompactCardContext.Provider value={Boolean(compact)}>
        <Card
          id={inOverlay ? undefined : result._id}
          data-testid="result-card"
          {...(!inOverlay && mapLink)}
          data-crisis-label={highlight?.label}
          onClick={(event) => {
            if (!inOverlay) mapLink.onClick?.();
            if (compact) openOnClick(event);
          }}
          // The map scrolls a result here below a sticky header (see scrollToResult).
          className={cn(
            compact && 'group',
            compact && (hasMore || isOpen) && 'cursor-pointer',
            'flex scroll-mt-[var(--result-scroll-margin,0px)] flex-col overflow-hidden transition-[box-shadow,border-color] duration-200 ease-out hover:border-primary/30 hover:shadow-md sm:p-4 print:border-none print:shadow-none',
            highlight && 'border-2 border-red-700 hover:border-red-700',
            inOverlay && 'overflow-visible',
          )}
        >
          <CardContent className="flex min-w-0 flex-col gap-2">
            {highlight && (
              <Badge
                variant="outline"
                className="w-fit border-red-700 bg-red-50 text-xs font-semibold text-red-700"
                data-testid="crisis-service-label"
              >
                {highlight.label}
              </Badge>
            )}
            {renderedComponents}
            {distance && !compact && !showsAddress && (
              <p
                className="text-muted-foreground text-sm"
                data-testid="card-distance"
              >
                {distance}
              </p>
            )}
            {compact && (
              <CardDetails
                result={result}
                shownIds={itemsToRender.map((item) => item.componentId)}
              />
            )}
            {footer}
          </CardContent>
        </Card>

        <Separator className="hidden border-b border-black bg-none print:block" />
      </CompactCardContext.Provider>
    </ListingAnalyticsProvider>
  );
}
