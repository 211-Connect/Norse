'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
} from 'react';

import type { ResultType } from '@/app/(app)/shared/store/results';

import { loadPagesThrough, nextPageOf } from './loaded-pages';
import { v2CallString, v2PrefetchOptions, useV2Locale } from './use-v2-search';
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

const REMEMBERED = new Map<string, LoadedPage[]>();
const REMEMBER_LIMIT = 8;

const remember = (key: string, pages: LoadedPage[]) => {
  REMEMBERED.delete(key);
  REMEMBERED.set(key, pages);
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
}): LoadedPages {
  const { enabled, params, currentPage, limit, total, cap, tenantId } = input;
  const locale = useV2Locale();
  const queryClient = useQueryClient();
  const withoutPage = new URLSearchParams(params.toString());
  withoutPage.delete('page');
  const key = `${tenantId}|${locale}|${v2CallString(withoutPage)}|${currentPage}`;

  const [state, setState] = useState<{ key: string; pages: LoadedPage[] }>(
    () => ({ key, pages: REMEMBERED.get(key) ?? [] }),
  );
  const pages = state.key === key ? state.pages : (REMEMBERED.get(key) ?? []);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const next = enabled
    ? nextPageOf({
        currentPage,
        extraPages: pages.length,
        limit: limit ?? 0,
        total,
        cap,
      })
    : null;

  const appendThrough = useCallback(
    async (target: number) => {
      if (!enabled || !limit) return false;
      const loaded = REMEMBERED.get(key) ?? [];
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
            v2PrefetchOptions({
              tenantId,
              locale,
              callString: v2CallString(call, cap),
              limit,
            }),
          );
          const parsed = v2Results(data, [], input.language);
          if (!parsed) throw new Error('no page');
          return { page, results: parsed.results, hits: data.search.hits.hits };
        },
      });
      if (answer.pages.length > loaded.length) {
        remember(key, answer.pages);
        setState({ key, pages: answer.pages });
      }
      if (answer.failed) setFailed(true);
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
      key,
      input.language,
      input.firstResults,
    ],
  );

  const loadThrough = useCallback(
    (target: number) => {
      pending.current += 1;
      setLoading(true);
      setFailed(false);
      const run = queue.current
        .then(() => appendThrough(target))
        .catch(() => {
          setFailed(true);
          return false;
        })
        .finally(() => {
          pending.current -= 1;
          if (pending.current === 0) setLoading(false);
        });
      queue.current = run;
      return run;
    },
    [appendThrough],
  );

  const loadMore = useCallback(() => {
    if (next === null || pending.current > 0) return;
    void loadThrough(next);
  }, [next, loadThrough]);

  return {
    pages,
    extraResults: pages.flatMap((page) => page.results),
    extraHits: pages.flatMap((page) => page.hits),
    hasMore: next !== null,
    loading,
    failed,
    loadMore,
    loadThrough,
  };
}
