'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAtomValue, useSetAtom } from 'jotai';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useTranslation } from 'react-i18next';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { useSearchResults } from '../context/search-results-context';
import {
  needTabPickAtom,
  needTabsAtom,
  useSelectNeedTab,
} from './need-tab-state';
import {
  completeAnswerForList,
  grownListParams,
  listChanges,
  cachedAnswerKey,
  listCallString,
  listEntries,
  offeredList,
  openList,
  type ResultList,
} from './result-lists';
import { loadListAhead, useLoadedPages } from './use-loaded-pages';
import {
  useV2Locale,
  useV2Navigate,
  useV2Search,
  useV2Url,
  v2SearchQueryOptions,
} from './use-v2-search';
import { formatCount } from './format-count';
import { ALL_RESULTS_TAB, shownTotalOf, type V2Response } from './v2-contract';

const countText = (data: V2Response | null | undefined) =>
  data ? formatCount(shownTotalOf(data)) : null;

export function useResultLists() {
  const { data, isPlaceholderData, placeBlocked } = useV2Search();
  const { params } = useV2Url();
  const { tenantId, search } = useAppConfig();
  const queryClient = useQueryClient();
  const locale = useV2Locale();
  const open = openList({ data, params, placeBlocked });
  const other: ResultList = open === 'all' ? 'best' : 'all';
  const callString = listCallString(params, other);
  const options = v2SearchQueryOptions({
    tenantId,
    locale,
    callString,
    limit: search.resultsLimit,
    enabled: false,
  });
  const kept = useQuery({
    ...options,
    queryKey:
      cachedAnswerKey(queryClient, tenantId, locale, callString) ??
      options.queryKey,
  });

  if (!open) return null;
  const openText = countText(data);
  const otherText = countText(
    completeAnswerForList(kept.data as V2Response, other),
  );
  return {
    open,
    entries: listEntries(params),
    hasRelevanceCutoff: offeredList(data) !== null,
    stale: isPlaceholderData,
    counts: (open === 'best'
      ? { best: openText, all: otherText }
      : { best: otherText, all: openText }) as Record<
      ResultList,
      string | null
    >,
  };
}

/**
 * Opens All below the Best rows on screen: All starts with the same rows, so it
 * loads first and then takes their place at once, with nothing moved.
 */
function useGrowToAll() {
  const { params } = useV2Url();
  const { tenantId, search } = useAppConfig();
  const { i18n } = useTranslation();
  const locale = useV2Locale();
  const queryClient = useQueryClient();
  const { currentPage } = useSearchResults();
  const { pages, tab } = useLoadedPages();
  const pathname = usePathname();
  const router = useRouter();
  const [isOpening, startTransition] = useTransition();
  const shown = params.toString();
  const latest = useRef<string | null>(shown);
  const [status, setStatus] = useState({
    shown,
    loading: false,
    failed: false,
  });

  useEffect(() => {
    latest.current = shown;
    return () => {
      latest.current = null;
    };
  }, [shown]);

  const grow = async () => {
    const next = grownListParams(params);
    setStatus({ shown, loading: true, failed: false });
    const loaded = await loadListAhead(
      {
        queryClient,
        tenantId,
        locale,
        language: i18n.language,
        limit: search.resultsLimit,
        params: next,
        tab,
      },
      currentPage,
      currentPage + pages.length,
    ).catch(() => false);
    if (latest.current !== shown) return;
    setStatus({ shown, loading: false, failed: !loaded });
    if (!loaded) return;
    startTransition(() =>
      router.replace(`${pathname}?${next.toString()}`, { scroll: false }),
    );
  };

  const isCurrent = status.shown === shown;
  return {
    grow,
    loading: isOpening || (isCurrent && status.loading),
    failed: isCurrent && status.failed,
  };
}

export function useSelectList(open: ResultList | null) {
  const selectTab = useSelectNeedTab();
  const setPick = useSetAtom(needTabPickAtom);
  const { active } = useAtomValue(needTabsAtom);
  const { write } = useV2Navigate('replace');
  const { grow, loading, failed } = useGrowToAll();
  const selectList = (list: ResultList) => {
    if (list === open) {
      selectTab(ALL_RESULTS_TAB);
      return;
    }
    setPick(null);
    if (list === 'all' && active === ALL_RESULTS_TAB) void grow();
    else write(listChanges(list));
  };
  return { selectList, loading, failed };
}
