'use client';

import { useQuery } from '@tanstack/react-query';
import { useSetAtom } from 'jotai';
import { useCallback } from 'react';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { needTabPickAtom, useSelectNeedTab } from './need-tab-state';
import {
  answerOfList,
  listChanges,
  listCountCall,
  offeredList,
  type ResultList,
} from './result-lists';
import {
  fetchV2,
  shouldRetryV2,
  useV2Locale,
  useV2Navigate,
  useV2Search,
  useV2Url,
} from './use-v2-search';
import {
  ALL_RESULTS_TAB,
  crisisViewOf,
  emergencyQuestionOf,
  totalOf,
  type V2Response,
} from './v2-contract';
import { V2_PAGE_FRESH_MS } from './loaded-pages';
import { cappedListTotal } from './v2-server-plan';

const countText = (data: V2Response | null | undefined) => {
  if (!data) return null;
  const { totalResults, isTotalCapped } = cappedListTotal(totalOf(data));
  return `${totalResults.toLocaleString()}${isTotalCapped ? '+' : ''}`;
};

export function useResultLists() {
  const { data, isPlaceholderData, placeBlocked } = useV2Search();
  const { params, crisis } = useV2Url();
  const { tenantId } = useAppConfig();
  const locale = useV2Locale();
  const view = crisisViewOf(
    emergencyQuestionOf(data),
    params.get('urgency'),
    crisis,
    isPlaceholderData,
  );
  const open = placeBlocked ? null : offeredList(data, view);
  const other: ResultList = open === 'all' ? 'best' : 'all';
  const callString = listCountCall(params, other);
  const counted = useQuery({
    queryKey: ['v2-list-count', tenantId, locale, callString],
    queryFn: ({ signal }) => fetchV2(tenantId, callString, 1, locale, signal),
    enabled: open !== null && !isPlaceholderData,
    retry: shouldRetryV2,
    staleTime: V2_PAGE_FRESH_MS,
    refetchOnWindowFocus: false,
  });

  if (!open) return null;
  const openText = countText(data);
  const otherText = countText(answerOfList(counted.data, other, view));
  return {
    open,
    stale: isPlaceholderData,
    counts: (open === 'best'
      ? { best: openText, all: otherText }
      : { best: otherText, all: openText }) as Record<
      ResultList,
      string | null
    >,
  };
}

export function useSelectList(open: ResultList | null) {
  const selectTab = useSelectNeedTab();
  const setPick = useSetAtom(needTabPickAtom);
  const { write } = useV2Navigate('replace');
  return useCallback(
    (list: ResultList) => {
      if (list === open) {
        selectTab(ALL_RESULTS_TAB);
        return;
      }
      setPick(null);
      write(listChanges(list));
    },
    [open, selectTab, setPick, write],
  );
}
