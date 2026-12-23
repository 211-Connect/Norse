import {
  ALL_RESULTS_TAB,
  nextV2Params,
  type CrisisView,
  type V2Changes,
  type V2Response,
} from './v2-contract';
import { v2CallString } from './v2-seed';

export type ResultList = NonNullable<V2Response['list']>;

const ENTRY_PREFIX = 'list:';

export const listEntry = (list: ResultList) => `${ENTRY_PREFIX}${list}`;

export const pickedList = (value: string): ResultList | null =>
  value === listEntry('best')
    ? 'best'
    : value === listEntry('all')
      ? 'all'
      : null;

export const offeredList = (
  data: Pick<V2Response, 'list'> | null | undefined,
  crisisView: CrisisView,
): ResultList | null => (crisisView === 'high' ? null : (data?.list ?? null));

export const menuValue = (open: ResultList | null, tab: string) =>
  open && tab === ALL_RESULTS_TAB ? listEntry(open) : tab;

export const listChanges = (list: ResultList): V2Changes => ({
  list: list === 'all' ? 'all' : null,
  need_tab: ALL_RESULTS_TAB,
});

export const listCountCall = (
  params: Pick<URLSearchParams, 'get' | 'toString'>,
  list: ResultList,
) =>
  v2CallString(nextV2Params(params, listChanges(list)), undefined, {
    withTabs: false,
  });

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
