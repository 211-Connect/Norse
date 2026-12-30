'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import type { ResultType } from '@/app/(app)/shared/store/results';

import {
  freshPages,
  lastSearchId,
  loadPagesThrough,
  loadStateOf,
  nextPageOf,
  statusFor,
  tabPageOf,
  withStatus,
  type LoadStatus,
  type LoadStatuses,
} from './loaded-pages';
import { v2CallString, v2PageLoadOptions, useV2Locale } from './use-v2-search';
import { isPartialAnswer } from './v2-answer-blocks';
import type { V2Hit } from './v2-contract';
import { v2Results } from './v2-results';

export type LoadedPage = {
  page: number;
  results: ResultType[];
  hits: V2Hit[];
  /** The page's own search (Norse-API's `x-search-id`): every page is its own search (docs/nav-from.md). */
  searchId?: string;
  /**
   * The page's hit ids in Norse-API's order, as in its `search` event's `results`: rank 1 is first. All of
   * them, also locations folded into another card and repeats of earlier pages.
   */
  rankedIds: string[];
};

export type LoadedPages = {
  pages: LoadedPage[];
  extraResults: ResultType[];
  extraHits: V2Hit[];
  hasMore: boolean;
  partial: boolean;
  loading: boolean;
  failed: boolean;
  loadMore: () => void;
  /** Loads the list to `page` to show a map pin's result: the visitor asked for no page, so none is recorded. */
  loadThroughForPin: (page: number) => Promise<boolean>;
  tab?: string;
};

export const NO_LOADED_PAGES: LoadedPages = {
  pages: [],
  extraResults: [],
  extraHits: [],
  hasMore: false,
  partial: false,
  loading: false,
  failed: false,
  loadMore: () => undefined,
  loadThroughForPin: () => Promise.resolve(false),
};

export const LoadedPagesContext = createContext<LoadedPages>(NO_LOADED_PAGES);

export const useLoadedPages = () => useContext(LoadedPagesContext);

const NO_PAGES: LoadedPage[] = [];
const REMEMBERED = new Map<string, { pages: LoadedPage[]; at: number }>();
const REMEMBER_LIMIT = 8;

const remember = (key: string, pages: LoadedPage[]) => {
  REMEMBERED.delete(key);
  REMEMBERED.set(key, { pages, at: Date.now() });
  if (REMEMBERED.size > REMEMBER_LIMIT) {
    REMEMBERED.delete(REMEMBERED.keys().next().value as string);
  }
};

export function useLoadMorePages(input: {
  enabled: boolean;
  params: URLSearchParams;
  currentPage: number;
  limit: number | undefined;
  total: number;
  tenantId: string | undefined;
  language: string;
  firstResults: readonly ResultType[];
  /** The searchId of the results above the loaded pages: the parent of the first `next_page`. */
  firstSearchId?: string;
  tab?: string;
  partial: boolean;
  reloading: boolean;
  reload: () => void;
}): LoadedPages {
  const { reloading, reload } = input;
  const partial = input.enabled && input.partial;
  const enabled = input.enabled && !partial;
  const { params, currentPage, limit, total, tenantId, tab } = input;
  const locale = useV2Locale();
  const queryClient = useQueryClient();
  const withoutPage = new URLSearchParams(params.toString());
  withoutPage.delete('page');
  const key = `${tenantId}|${locale}|${v2CallString(withoutPage)}|${currentPage}|${tab ?? ''}`;

  const [state, setState] = useState<{ key: string; pages: LoadedPage[] }>(
    () => ({ key, pages: freshPages(REMEMBERED.get(key), Date.now()) }),
  );
  const keptPages =
    state.key === key
      ? state.pages
      : freshPages(REMEMBERED.get(key), Date.now());
  const pages = partial ? NO_PAGES : keptPages;
  const [statuses, setStatuses] = useState<LoadStatuses>({});
  const pending = useRef(new Map<string, number>());
  const queue = useRef<{ key: string; tail: Promise<unknown> }>({
    key,
    tail: Promise.resolve(),
  });

  const next = enabled
    ? nextPageOf({
        currentPage,
        extraPages: pages.length,
        limit: limit ?? 0,
        total,
      })
    : null;

  const drops = useRef(0);
  useEffect(() => {
    if (!partial) return;
    drops.current += 1;
    REMEMBERED.delete(key);
    setState({ key, pages: NO_PAGES });
  }, [partial, key]);

  const settle = useCallback(
    (change: Partial<LoadStatus>) =>
      setStatuses((prev) => withStatus(prev, key, change)),
    [key],
  );

  const appendThrough = useCallback(
    async (target: number, visitor: boolean) => {
      if (!enabled || !limit) return false;
      const dropsBefore = drops.current;
      const entry = REMEMBERED.get(key);
      const shown = state.key === key ? state.pages : [];
      const loaded = shown.length
        ? (entry?.pages ?? shown)
        : freshPages(entry, Date.now());
      const answer = await loadPagesThrough<LoadedPage>({
        loaded,
        first: input.firstResults,
        target,
        nextPage: (extraPages) =>
          nextPageOf({ currentPage, extraPages, limit, total }),
        fetchPage: async (page, earlier) => {
          const call = new URLSearchParams(withoutPage.toString());
          call.set('page', String(page));
          const parent = lastSearchId(input.firstSearchId, earlier);
          const options = v2PageLoadOptions({
            tenantId,
            locale,
            callString: v2CallString(call, { tab, withTabs: false }),
            limit,
            // "Load more": a search of the visitor's, the next page of the one above it.
            visitor,
            nav: parent
              ? { searchId: parent, refinementType: 'next_page' }
              : undefined,
          });
          let data = await queryClient.fetchQuery(options);
          // It joined a pin lookup's call for the same page, made for nobody: make the visitor's own.
          if (visitor && data.background) {
            data = await queryClient.fetchQuery(options);
          }
          if (isPartialAnswer(data)) throw new Error('partial page');
          const view = tabPageOf(data, tab);
          if (!view) throw new Error('no tab page');
          const parsed = v2Results(view, [], input.language);
          if (!parsed) throw new Error('no page');
          return {
            page,
            results: parsed.results,
            hits: view.search.hits.hits,
            searchId: data.searchId,
            rankedIds: view.search.hits.hits.map((hit) => hit._id),
          };
        },
      });
      if (drops.current !== dropsBefore) return false;
      if (answer.pages.length > loaded.length) {
        remember(key, answer.pages);
        setState({ key, pages: answer.pages });
      }
      if (answer.failed) settle({ failed: true });
      return target <= currentPage + answer.pages.length;
    },
    [
      enabled,
      limit,
      total,
      currentPage,
      queryClient,
      tenantId,
      locale,
      tab,
      key,
      state,
      settle,
      input.language,
      input.firstResults,
      input.firstSearchId,
    ],
  );

  const loadThrough = useCallback(
    (target: number, visitor: boolean) => {
      pending.current.set(key, (pending.current.get(key) ?? 0) + 1);
      settle({ loading: true, failed: false });
      const before =
        queue.current.key === key ? queue.current.tail : Promise.resolve();
      const run = before
        .then(() => appendThrough(target, visitor))
        .catch(() => {
          settle({ failed: true });
          return false;
        })
        .finally(() => {
          const left = (pending.current.get(key) ?? 1) - 1;
          pending.current.set(key, left);
          if (left === 0) settle({ loading: false });
        });
      queue.current = { key, tail: run };
      return run;
    },
    [key, appendThrough, settle],
  );

  const loadMore = useCallback(() => {
    if (partial) {
      settle({ failed: false });
      reload();
      return;
    }
    if (next === null || pending.current.get(key)) return;
    void loadThrough(next, true);
  }, [partial, reload, settle, next, key, loadThrough]);

  const loadThroughForPin = useCallback(
    (target: number) => loadThrough(target, false),
    [loadThrough],
  );

  const extraResults = useMemo(
    () => pages.flatMap((page) => page.results),
    [pages],
  );
  const extraHits = useMemo(() => pages.flatMap((page) => page.hits), [pages]);

  return {
    pages,
    extraResults,
    extraHits,
    partial,
    ...loadStateOf({
      partial,
      reloading,
      next,
      status: statusFor(statuses, key),
    }),
    loadMore,
    loadThroughForPin,
    tab,
  };
}
