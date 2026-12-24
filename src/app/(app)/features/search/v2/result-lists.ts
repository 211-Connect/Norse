import type { QueryClient } from '@tanstack/react-query';

import {
  ALL_RESULTS_TAB,
  nextV2Params,
  type CrisisView,
  type V2Changes,
  type V2Response,
} from './v2-contract';
import { isPartialAnswer } from './v2-answer-blocks';
import { organizationFilterOf } from './v2-organization-line';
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
  crisisView: CrisisView,
): ResultList | null => {
  const cutoff = data?.relevance_cutoff;
  if (crisisView === 'high' || !cutoff) return null;
  return LIST_OF_CUTOFF[cutoff] ?? null;
};

export const openList = ({
  data,
  crisisView,
  params,
  placeBlocked,
}: {
  data: Pick<V2Response, 'relevance_cutoff'> | null | undefined;
  crisisView: CrisisView;
  params: Pick<URLSearchParams, 'get'>;
  placeBlocked: boolean;
}): ResultList | null =>
  placeBlocked || organizationFilterOf(params) !== null
    ? null
    : offeredList(data, crisisView);

export const answerOfList = <
  T extends Pick<V2Response, 'relevance_cutoff' | 'notices'>,
>(
  data: T | null | undefined,
  list: ResultList,
  crisisView: CrisisView,
): T | null =>
  !isPartialAnswer(data) && offeredList(data, crisisView) === list
    ? (data as T)
    : null;

export const menuValue = (open: ResultList | null, tab: string) =>
  open && tab === ALL_RESULTS_TAB ? listEntry(open) : tab;

export const listChanges = (list: ResultList): V2Changes => ({
  relevance_cutoff: list === 'all' ? 'loose' : null,
  need_tab: ALL_RESULTS_TAB,
});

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

export const keptAnswerKey = (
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
