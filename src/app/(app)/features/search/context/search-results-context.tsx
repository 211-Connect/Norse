'use client';

import { PropsWithChildren, createContext, useContext } from 'react';

import { type ResultType } from '@/app/(app)/shared/store/results';

import { type SearchPin } from '../utils/map-pins';
import { type SortOption } from '@/app/(app)/shared/utils/getSortOption';
import { type FiltersMap } from '@/types/search';
import { isValidCoordinate } from '@/utils/isValidCoordinate';

/**
 * Read-only result of the `/search` request, rendered by the server page.
 *
 * This deliberately lives in React context rather than Jotai: the Jotai store
 * outlives client navigations and `useHydrateAtoms` only writes once per
 * store, so atoms showed the previous page's values until a post-paint sync
 * effect ran ("0 of 0" next to rendered results). Context carries the current
 * request's values on the very first render, server and client alike.
 */
export type SearchResultsData = {
  results: ResultType[];
  totalResults: number;
  /** `totalResults` was cut to the map's limit: more resources match than it says. */
  isTotalCapped: boolean;
  /**
   * Query of `/api/search-pins`, which the map fetches for every result's pin,
   * or null to map only the current page's `results`.
   */
  pinsQuery: string | null;
  /**
   * Every result's pin when the search response carried them (v2 `include_pins`):
   * undefined when it had none (read failed, older API, placeholder data):
   * the map then fetches them with `pinsQuery`.
   */
  pins?: SearchPin[];
  isLoadingResults?: boolean;
  /** 1-based page of `results`. */
  currentPage: number;
  filters: FiltersMap;
  /** Sort the server actually applied (see `getSortOption`). */
  sort: SortOption;
  /** Search origin from the URL `coords`, which is what the server sorts and filters by. */
  coordinates: number[] | null;
  /** Area the server filtered by (URL `region`), whose outline the map draws; null for a point search. */
  region: string | null;
  /**
   * The searchId of the search these results came from (Norse-API's `x-search-id`, or Norse's own on a
   * cache hit). Result clicks, page changes and refinements put it in the `nav-from` cookie
   * (docs/nav-from.md). Undefined when unknown: then no cookie is set.
   */
  searchId?: string;
  /**
   * v2 (ISS-3146): the search and rank of each listed result by `_id`, when the list holds more than one
   * search (loaded pages are each their own search). A click uses it instead of `searchId` and the index.
   */
  resultNav?: ReadonlyMap<string, ResultNav>;
  /** Miles past `region`'s outline the server searched; 0 for "Area only". */
  regionMiles: number;
  /** A point search's radius in miles, drawn around `coordinates`; 0 for "Any" and area searches. */
  pointMiles?: number;
};

/** Where a listed result came from: its search and its 1-based rank in that search. */
export type ResultNav = { searchId: string; rank: number };

export type SearchResultsContextValue = SearchResultsData & {
  hasSearchCoordinates: boolean;
};

const SearchResultsContext = createContext<SearchResultsContextValue | null>(
  null,
);

export function SearchResultsProvider({
  value,
  children,
}: PropsWithChildren<{ value: SearchResultsData }>) {
  return (
    <SearchResultsContext.Provider
      value={{
        ...value,
        hasSearchCoordinates: isValidCoordinate(value.coordinates),
      }}
    >
      {children}
    </SearchResultsContext.Provider>
  );
}

/** The results context, or null outside a `SearchResultsProvider` (e.g. a card on the favorites page). */
export function useOptionalSearchResults(): SearchResultsContextValue | null {
  return useContext(SearchResultsContext);
}

export function useSearchResults(): SearchResultsContextValue {
  const value = useContext(SearchResultsContext);

  if (!value) {
    throw new Error(
      'useSearchResults must be used within a SearchResultsProvider',
    );
  }

  return value;
}
