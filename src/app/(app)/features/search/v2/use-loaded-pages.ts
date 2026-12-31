'use client';

import { type QueryClient, useQueryClient } from '@tanstack/react-query';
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
  loadPagesThrough,
  loadStateOf,
  nextPageOf,
  statusFor,
  tabPageOf,
  withStatus,
  type LoadStatus,
  type LoadStatuses,
} from './loaded-pages';
import {
  firstPageCallString,
  v2CallString,
  v2PageLoadOptions,
  useV2Locale,
} from './use-v2-search';
import { isPartialAnswer } from './v2-answer-blocks';
import type { V2Hit, V2Response } from './v2-contract';
import { v2Results } from './v2-results';

export type LoadedPage = { page: number; results: ResultType[]; hits: V2Hit[] };

export type LoadedPages = {
  pages: LoadedPage[];
  extraResults: ResultType[];
  extraHits: V2Hit[];
  hasMore: boolean;
  partial: boolean;
  loading: boolean;
  failed: boolean;
  loadMore: () => void;
  loadThrough: (page: number) => Promise<boolean>;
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
  loadThrough: () => Promise.resolve(false),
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

type ListSource = {
  queryClient: QueryClient;
  tenantId: string | undefined;
  locale: string | undefined;
  language: string;
  limit: number | undefined;
  params: URLSearchParams;
  tab?: string;
};

const withoutPage = (params: URLSearchParams) => {
  const rest = new URLSearchParams(params.toString());
  rest.delete('page');
  return rest;
};

const listKeyOf = (
  { tenantId, locale, params, tab }: Omit<ListSource, 'queryClient'>,
  currentPage: number,
) =>
  `${tenantId}|${locale}|${v2CallString(withoutPage(params))}|${currentPage}|${tab ?? ''}`;

const resultsOfPage = (data: V2Response, { tab, language }: ListSource) => {
  if (isPartialAnswer(data)) throw new Error('partial page');
  const view = tabPageOf(data, tab);
  if (!view) throw new Error('no tab page');
  const parsed = v2Results(view, [], language);
  if (!parsed) throw new Error('no page');
  return { results: parsed.results, hits: view.search.hits.hits };
};

const fetchListPage = async (
  source: ListSource,
  page: number,
): Promise<LoadedPage> => {
  const { queryClient, tenantId, locale, limit, params, tab } = source;
  const call = withoutPage(params);
  call.set('page', String(page));
  const data = await queryClient.fetchQuery(
    v2PageLoadOptions({
      tenantId,
      locale,
      callString: v2CallString(call, { tab, withTabs: false }),
      limit,
    }),
  );
  return { page, ...resultsOfPage(data, source) };
};

/** Loads a list that is not open yet, so that it opens with these pages on it. */
export async function loadListAhead(
  source: ListSource,
  currentPage: number,
  lastPage: number,
): Promise<boolean> {
  const { queryClient, tenantId, locale, limit, params } = source;
  const data = await queryClient.fetchQuery(
    v2PageLoadOptions({
      tenantId,
      locale,
      callString: firstPageCallString(params, limit),
      limit,
    }),
  );
  if (lastPage <= currentPage) return true;
  const { pages, failed } = await loadPagesThrough<LoadedPage>({
    loaded: [],
    first: resultsOfPage(data, source).results,
    target: lastPage,
    nextPage: (extraPages) => currentPage + extraPages + 1,
    fetchPage: (page) => fetchListPage(source, page),
  });
  if (!failed) remember(listKeyOf(source, currentPage), pages);
  return !failed;
}

export function useLoadMorePages(input: {
  enabled: boolean;
  params: URLSearchParams;
  currentPage: number;
  limit: number | undefined;
  total: number;
  tenantId: string | undefined;
  language: string;
  firstResults: readonly ResultType[];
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
  const source: ListSource = {
    queryClient,
    tenantId,
    locale,
    language: input.language,
    limit,
    params,
    tab,
  };
  const key = listKeyOf(source, currentPage);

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
    async (target: number) => {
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
        fetchPage: (page) => fetchListPage(source, page),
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
    ],
  );

  const loadThrough = useCallback(
    (target: number) => {
      pending.current.set(key, (pending.current.get(key) ?? 0) + 1);
      settle({ loading: true, failed: false });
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
    if (partial) {
      settle({ failed: false });
      reload();
      return;
    }
    if (next === null || pending.current.get(key)) return;
    void loadThrough(next);
  }, [partial, reload, settle, next, key, loadThrough]);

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
    loadThrough,
    tab,
  };
}
