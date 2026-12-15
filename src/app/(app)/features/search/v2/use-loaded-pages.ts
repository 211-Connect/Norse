'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';

import type { ResultType } from '@/app/(app)/shared/store/results';

import {
  freshPages,
  loadPagesThrough,
  nextPageOf,
  statusFor,
  type LoadStatus,
} from './loaded-pages';
import { v2CallString, v2PageLoadOptions, useV2Locale } from './use-v2-search';
import type { V2Hit } from './v2-contract';
import { v2Results } from './v2-results';

export type LoadedPage = { page: number; results: ResultType[]; hits: V2Hit[] };

export type LoadedPages = {
  pages: LoadedPage[];
  extraResults: ResultType[];
  extraHits: V2Hit[];
  hasMore: boolean;
  loading: boolean;
  failed: boolean;
  loadMore: () => void;
  loadThrough: (page: number) => Promise<boolean>;
};

export const NO_LOADED_PAGES: LoadedPages = {
  pages: [],
  extraResults: [],
  extraHits: [],
  hasMore: false,
  loading: false,
  failed: false,
  loadMore: () => undefined,
  loadThrough: () => Promise.resolve(false),
};

export const LoadedPagesContext = createContext<LoadedPages>(NO_LOADED_PAGES);

export const useLoadedPages = () => useContext(LoadedPagesContext);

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
  cap?: number;
  tenantId: string | undefined;
  language: string;
  firstResults: readonly ResultType[];
  tab?: string;
}): LoadedPages {
  const { enabled, params, currentPage, limit, total, cap, tenantId, tab } =
    input;
  const locale = useV2Locale();
  const queryClient = useQueryClient();
  const withoutPage = new URLSearchParams(params.toString());
  withoutPage.delete('page');
  const key = `${tenantId}|${locale}|${v2CallString(withoutPage)}|${currentPage}|${tab ?? ''}`;

  const [state, setState] = useState<{ key: string; pages: LoadedPage[] }>(
    () => ({ key, pages: freshPages(REMEMBERED.get(key), Date.now()) }),
  );
  const pages =
    state.key === key
      ? state.pages
      : freshPages(REMEMBERED.get(key), Date.now());
  const [status, setStatus] = useState<LoadStatus>({
    key,
    loading: false,
    failed: false,
  });
  const { loading, failed } = statusFor(status, key);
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
        cap,
      })
    : null;

  const settle = useCallback(
    (change: Partial<LoadStatus>) =>
      setStatus((prev) => (prev.key === key ? { ...prev, ...change } : prev)),
    [key],
  );

  const appendThrough = useCallback(
    async (target: number) => {
      if (!enabled || !limit) return false;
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
          nextPageOf({ currentPage, extraPages, limit, total, cap }),
        fetchPage: async (page) => {
          const call = new URLSearchParams(withoutPage.toString());
          call.set('page', String(page));
          const data = await queryClient.fetchQuery(
            v2PageLoadOptions({
              tenantId,
              locale,
              callString: v2CallString(call, cap, { tab, withTabs: false }),
              limit,
            }),
          );
          const tabHits = tab
            ? data.need_tabs?.find((t) => t.key === tab)?.hits
            : undefined;
          if (tab && !tabHits) throw new Error('no tab page');
          const view = tabHits
            ? { ...data, search: { hits: { hits: tabHits } } }
            : data;
          const parsed = v2Results(view, [], input.language);
          if (!parsed) throw new Error('no page');
          return { page, results: parsed.results, hits: view.search.hits.hits };
        },
      });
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
      cap,
      tab,
      key,
      state,
      settle,
      input.language,
      input.firstResults,
    ],
  );

  const loadThrough = useCallback(
    (target: number) => {
      pending.current.set(key, (pending.current.get(key) ?? 0) + 1);
      setStatus({ key, loading: true, failed: false });
      const before =
        queue.current.key === key ? queue.current.tail : Promise.resolve();
      const run = before
        .then(() => appendThrough(target))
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
    if (next === null || pending.current.get(key)) return;
    void loadThrough(next);
  }, [next, key, loadThrough]);

  const extraResults = useMemo(
    () => pages.flatMap((page) => page.results),
    [pages],
  );
  const extraHits = useMemo(() => pages.flatMap((page) => page.hits), [pages]);

  return {
    pages,
    extraResults,
    extraHits,
    hasMore: next !== null,
    loading,
    failed,
    loadMore,
    loadThrough,
  };
}
