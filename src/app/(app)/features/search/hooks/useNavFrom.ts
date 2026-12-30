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

import {
  type ResultNav,
  useOptionalSearchResults,
} from '../context/search-results-context';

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
  const resultNav = searchResults?.resultNav;

  return useCallback(
    (event: MouseEvent<HTMLElement>) => {
      const anchor = event.currentTarget;
      if (!(anchor instanceof HTMLAnchorElement)) return;
      const origin = resultNavOf(result._id, { searchId, results, resultNav });
      if (!origin) return;
      setNavFromCookie(
        {
          routeKind: 'resource',
          searchId: origin.searchId,
          rank: origin.rank,
          entry: cardEntryOf(entry),
        },
        anchor.pathname,
      );
    },
    [searchId, results, resultNav, result._id, entry],
  );
}

/**
 * The search and rank a click on result `id` names: from `resultNav` when the list has it (v2, where
 * loaded pages are each their own search), else `searchId` and the result's place in `results`.
 */
export function resultNavOf(
  id: string,
  list: {
    searchId?: string;
    results?: readonly Pick<ResultType, '_id'>[];
    resultNav?: ReadonlyMap<string, ResultNav>;
  },
): ResultNav | undefined {
  if (list.resultNav) return list.resultNav.get(id);
  if (!list.searchId || !list.results) return undefined;
  const index = list.results.findIndex((item) => item._id === id);
  return index < 0 ? undefined : { searchId: list.searchId, rank: index + 1 };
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
