'use client';

import { type MouseEvent, useCallback } from 'react';

import {
  pushTargetPathname,
  setNavFromCookie,
} from '@/app/(app)/shared/lib/nav-from/nav-from-client';
import type { ResourceEntry } from '@/app/(app)/shared/lib/analytics';
import {
  type RefinementType,
  cardEntryOf,
} from '@/app/(app)/shared/lib/nav-from/nav-from';
import type { ResultType } from '@/app/(app)/shared/store/results';

import { useOptionalSearchResults } from '../context/search-results-context';

/**
 * Click handler for a link from a result card to its resource page: sets `nav-from` to
 * `<searchId>.result.<rank>.<entry>` (docs/nav-from.md), rank being the card's 1-based position in the
 * results on screen and entry the card's `useResourceCardEntry`. Does nothing outside a results page, or
 * while the search's searchId is unknown.
 */
export function useResultNavFromClick(
  result: Pick<ResultType, '_id'>,
  entry: ResourceEntry,
): (event: MouseEvent<HTMLElement>) => void {
  const searchResults = useOptionalSearchResults();
  const searchId = searchResults?.searchId;
  const results = searchResults?.results;

  return useCallback(
    (event: MouseEvent<HTMLElement>) => {
      const anchor = event.currentTarget;
      if (!searchId || !results || !(anchor instanceof HTMLAnchorElement)) {
        return;
      }
      const index = results.findIndex((item) => item._id === result._id);
      if (index < 0) return;
      setNavFromCookie(
        {
          routeKind: 'resource',
          searchId,
          rank: index + 1,
          entry: cardEntryOf(entry),
        },
        anchor.pathname,
      );
    },
    [searchId, results, result._id, entry],
  );
}

/**
 * Marks the navigation that is about to happen as a page change or refinement of the search on screen:
 * sets `nav-from` to `<searchId>.<refinementType>` for the search page it leads to. `target` is an anchor
 * (its resolved path) or the href passed to `router.push`. Does nothing while the searchId is unknown.
 */
export function useMarkRefinement(): (
  refinementType: RefinementType,
  target: HTMLAnchorElement | string,
) => void {
  const searchId = useOptionalSearchResults()?.searchId;

  return useCallback(
    (refinementType: RefinementType, target: HTMLAnchorElement | string) => {
      if (!searchId) return;
      setNavFromCookie(
        { routeKind: 'search', searchId, refinementType },
        typeof target === 'string'
          ? pushTargetPathname(target)
          : target.pathname,
      );
    },
    [searchId],
  );
}
