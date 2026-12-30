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
import { resultNavOf } from '../hooks/useNavFrom';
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
 * The search and 1-based position the card came from, for its AnalyticsV2 clicks: the same pair as in
 * `nav-from` (resultNavOf), so on v2 a card of a loaded page names that page's own search. A card with
 * no known search carries neither. `null` outside search results (a favourites card): the contract has
 * no placement for it, so it records nothing.
 */
function useCardListingAnalytics(resultKey: string): ListingAnalytics | null {
  const searchResults = useOptionalSearchResults();
  const searchId = searchResults?.searchId;
  const results = searchResults?.results;
  const resultNav = searchResults?.resultNav;
  const onResults = searchResults !== null;
  return useMemo(() => {
    if (!onResults) return null;
    const origin = resultNavOf(resultKey, { searchId, results, resultNav });
    return {
      placement: 'search_card',
      searchId: origin?.searchId,
      rank: origin?.rank ?? null,
    };
  }, [onResults, searchId, results, resultNav, resultKey]);
}

interface CardLayoutRendererProps {
  layout: SearchCardLayoutConfig;
  result: ResultType;
  footer?: ReactNode;
  highlight?: { label: string };
  distance?: string;
  rank?: number;
  compact?: boolean;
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
          id={result._id}
          data-testid="result-card"
          {...mapLink}
          onClick={(event) => {
            mapLink.onClick?.();
            if (compact) openOnClick(event);
          }}
          // The map scrolls a result here below a sticky header (see scrollToResult).
          className={cn(
            compact && 'group',
            compact && (hasMore || isOpen) && 'cursor-pointer',
            'flex scroll-mt-[var(--result-scroll-margin,0px)] flex-col overflow-hidden transition-[box-shadow,border-color] duration-200 ease-out hover:border-primary/30 hover:shadow-md sm:p-4 print:border-none print:shadow-none',
            highlight && 'border-2 border-red-700 hover:border-red-700',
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
