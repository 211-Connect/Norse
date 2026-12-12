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

import { appendNew, freshPages, loadSlot, nextPageOf } from './loaded-pages';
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
};

export const NO_LOADED_PAGES: LoadedPages = {
  pages: [],
  extraResults: [],
  extraHits: [],
  hasMore: false,
  loading: false,
  failed: false,
  loadMore: () => undefined,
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
  const [loadingKeys, setLoadingKeys] = useState<readonly string[]>([]);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const slot = useRef(loadSlot());
  const loading = loadingKeys.includes(key);
  const failed = failedKey === key;

  const next = enabled
    ? nextPageOf({
        currentPage,
        extraPages: pages.length,
        limit: limit ?? 0,
        total,
        cap,
      })
    : null;

  const loadMore = useCallback(() => {
    if (next === null || !limit || !slot.current.start(key)) return;
    setLoadingKeys((current) => [...current, key]);
    setFailedKey(null);
    const call = new URLSearchParams(withoutPage.toString());
    call.set('page', String(next));
    queryClient
      .fetchQuery(
        v2PrefetchOptions({
          tenantId,
          locale,
          callString: v2CallString(call, cap, { tab, withTabs: false }),
          limit,
        }),
      )
      .then((data) => {
        const tabHits = tab
          ? data.need_tabs?.find((t) => t.key === tab)?.hits
          : undefined;
        if (tab && !tabHits) throw new Error('no tab page');
        const view = tabHits
          ? { ...data, search: { hits: { hits: tabHits } } }
          : data;
        const parsed = v2Results(view, [], input.language);
        if (!parsed) throw new Error('no page');
        const earlier = [
          ...input.firstResults,
          ...pages.flatMap((page) => page.results),
        ];
        const added: LoadedPage = {
          page: next,
          results: appendNew(earlier, parsed.results),
          hits: view.search.hits.hits,
        };
        const merged = [...pages, added];
        remember(key, merged);
        setState({ key, pages: merged });
      })
      .catch(() => setFailedKey(key))
      .finally(() => {
        slot.current.end(key);
        setLoadingKeys((current) => current.filter((k) => k !== key));
      });
  }, [
    next,
    limit,
    queryClient,
    tenantId,
    locale,
    cap,
    tab,
    key,
    pages,
    input.language,
    input.firstResults,
  ]);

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
  };
}
