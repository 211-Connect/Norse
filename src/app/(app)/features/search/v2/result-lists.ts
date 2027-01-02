import type { QueryClient } from '@tanstack/react-query';

import {
  ALL_RESULTS_TAB,
  nextV2Params,
  type V2Changes,
  type V2Response,
} from './v2-contract';
import { isPartialAnswer } from './v2-answer-blocks';
import { v2CallString } from './v2-seed';

export type ResultList = 'best' | 'all';

const ENTRY_PREFIX = 'list:';

export const listEntry = (list: ResultList) => `${ENTRY_PREFIX}${list}`;

export const pickedList = (value: string): ResultList | null =>
  value === listEntry('best')
    ? 'best'
    : value === listEntry('all')
      ? 'all'
      : null;

const LIST_OF_CUTOFF = { on: 'best', loose: 'all' } as const;

export const offeredList = (
  data: Pick<V2Response, 'relevance_cutoff'> | null | undefined,
): ResultList | null => {
  const cutoff = data?.relevance_cutoff;
  return cutoff ? (LIST_OF_CUTOFF[cutoff] ?? null) : null;
};

const askedList = (params: Pick<URLSearchParams, 'get'>): ResultList =>
  params.get('relevance_cutoff') === 'loose' ? 'all' : 'best';

export const listEntries = (
  params: Pick<URLSearchParams, 'get' | 'entries'>,
): readonly ResultList[] =>
  new URLSearchParams(v2CallString(params)).has('query')
    ? ['best', 'all']
    : ['all'];

export const openList = ({
  data,
  params,
  placeBlocked,
}: {
  data: Pick<V2Response, 'relevance_cutoff'> | null | undefined;
  params: Pick<URLSearchParams, 'get' | 'entries'>;
  placeBlocked: boolean;
}): ResultList | null => {
  if (placeBlocked || !data) return null;
  if (!listEntries(params).includes('best')) return 'all';
  return offeredList(data) ?? askedList(params);
};

export const completeAnswerForList = <
  T extends Pick<V2Response, 'relevance_cutoff' | 'notices'>,
>(
  data: T | null | undefined,
  list: ResultList,
): T | null =>
  data && !isPartialAnswer(data) && (offeredList(data) ?? list) === list
    ? data
    : null;

export const menuValue = (open: ResultList | null, tab: string) =>
  open && tab === ALL_RESULTS_TAB ? listEntry(open) : tab;

export const listChanges = (list: ResultList): V2Changes => ({
  relevance_cutoff: list === 'all' ? 'loose' : null,
  need_tab: ALL_RESULTS_TAB,
});

/** The URL of All that starts at the page the open list starts at. */
export const grownListParams = (
  params: Pick<URLSearchParams, 'get' | 'toString'>,
) => {
  const next = nextV2Params(params, listChanges('all'));
  const page = params.get('page');
  if (page) next.set('page', page);
  return next;
};

export const listCallString = (
  params: Pick<URLSearchParams, 'get' | 'toString'>,
  list: ResultList,
) => v2CallString(nextV2Params(params, listChanges(list)));

const searchOfCall = (callString: string) => {
  const call = new URLSearchParams(callString);
  call.delete('page');
  call.delete('include_pins');
  return call.toString();
};

export const cachedAnswerKey = (
  client: QueryClient,
  tenantId: string | undefined,
  locale: string | undefined,
  callString: string,
) => {
  const search = searchOfCall(callString);
  return client
    .getQueryCache()
    .findAll({ queryKey: ['v2-search', tenantId, locale] })
    .filter(
      (entry) =>
        entry.state.data !== undefined &&
        searchOfCall(String(entry.queryKey[3])) === search,
    )
    .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)[0]?.queryKey;
};

export const isEndOfBest = ({
  open,
  tab,
  hasMore,
  stale,
}: {
  open: ResultList | null;
  tab: string;
  hasMore: boolean;
  stale: boolean;
}) => open === 'best' && tab === ALL_RESULTS_TAB && !hasMore && !stale;
