'use client';

import { createContext, type ReactNode, useCallback, useContext } from 'react';

import type {
  Placement,
  ResourceClickEventName,
} from '@/lib/analytics-events/browser-events';

import { trackBrowserEvent } from '../lib/browser-events';

/**
 * Where a listing is shown, for its AnalyticsV2 click events (docs/analytics-events.md, "Browser
 * events"): a result card (`search_card`) or the resource page (`resource_page`), and the search it was
 * reached from. `rank` is the listing's 1-based position on the results page that `searchId` names, so
 * it is set only with a `searchId`; the page number is in that search's `search` event.
 */
export type ListingAnalytics = {
  placement: Placement;
  searchId?: string | null;
  rank?: number | null;
};

const ListingAnalyticsContext = createContext<ListingAnalytics | null>(null);

/** `value: null` records nothing inside, e.g. a card outside search results (favourites). */
export function ListingAnalyticsProvider({
  value,
  children,
}: {
  value: ListingAnalytics | null;
  children: ReactNode;
}) {
  return (
    <ListingAnalyticsContext.Provider value={value}>
      {children}
    </ListingAnalyticsContext.Provider>
  );
}

/** The search fields of an event: `rank` only with its `searchId`. */
export function fromSearch(
  searchId: string | null | undefined,
  rank: number | null | undefined,
): { searchId?: string; rank?: number } {
  if (!searchId) return {};
  return {
    searchId,
    ...(typeof rank === 'number' && rank > 0 && { rank }),
  };
}

/**
 * Records AnalyticsV2 events for the listing a control belongs to, with its placement and search.
 * Outside a card or resource page (no provider) it records nothing: a control there has no placement.
 */
export function useListingAnalytics() {
  const listing = useContext(ListingAnalyticsContext);

  const click = useCallback(
    (event: ResourceClickEventName, serviceAtLocationId: string) => {
      if (!listing || !serviceAtLocationId) return;
      trackBrowserEvent({
        event,
        serviceAtLocationId,
        placement: listing.placement,
        ...fromSearch(listing.searchId, listing.rank),
      });
    },
    [listing],
  );

  const favoriteAdded = useCallback(
    (serviceAtLocationId: string, favoriteListId: string) => {
      if (!listing || !serviceAtLocationId || !favoriteListId) return;
      trackBrowserEvent({
        event: 'favorite_add_to_list',
        serviceAtLocationId,
        favoriteListId,
        placement: listing.placement,
        ...fromSearch(listing.searchId, listing.rank),
      });
    },
    [listing],
  );

  return { click, favoriteAdded };
}
