'use client';

import { atom, useSetAtom, useStore } from 'jotai';
import { useCallback, useEffect, useRef } from 'react';

import { useV2Url } from './use-v2-search';
import { ALL_RESULTS_TAB, resolveNeedTab, type NeedTab } from './v2-contract';

export const TAB_SWITCH_MS = 250;

export type NeedTabsState = {
  tabs: NeedTab[];
  active: string;
  holdsOwnHits?: boolean;
  failed?: boolean;
  search?: string;
};

export const NO_NEED_TABS: NeedTabsState = {
  tabs: [],
  active: ALL_RESULTS_TAB,
};

export const needTabsFor = (state: NeedTabsState, search: string) =>
  state.search === search ? state : NO_NEED_TABS;

export const needTabsAtom = atom<NeedTabsState>(NO_NEED_TABS);

export const needTabsLoadingAtom = atom(false);

export const openNeedTabsAtom = atom((get) =>
  get(needTabsLoadingAtom) ? NO_NEED_TABS : get(needTabsAtom),
);

export const nextNeedTabs = (
  previous: NeedTabsState,
  next: NeedTabsState,
  isPlaceholderData: boolean,
) => (isPlaceholderData ? previous : next);

export const ownHitsTabOf = (
  state: NeedTabsState,
  search: string,
  picked: string | null,
) => {
  const { tabs, active, holdsOwnHits } = needTabsFor(state, search);
  return holdsOwnHits === true ? resolveNeedTab(tabs, picked, active) : null;
};

export const apiTabCountOf = (
  state: NeedTabsState,
  search: string,
  picked: string | null,
) => {
  const { tabs, active: held } = needTabsFor(state, search);
  const active = resolveNeedTab(tabs, picked, held);
  return active === ALL_RESULTS_TAB
    ? null
    : (tabs.find((tab) => tab.key === active)?.count ?? null);
};

export const pickedNeedTab = (
  pick: { key: string; search: string } | null,
  rawSearch: string,
  urlTab: string | null,
) => (pick && pick.search === rawSearch ? pick.key : urlTab);

export const activeNeedTabAtom = atom((get) => get(needTabsAtom).active);

export const tabScrollMemory: { leave: ((key: string) => void) | null } = {
  leave: null,
};

export const needTabPickAtom = atom<{ key: string; search: string } | null>(
  null,
);

export const needTabSwitchingAtom = atom(false);

export const tabTotalAtom = atom<number | null>(null);

export const visibleCardIdsAtom = atom<ReadonlySet<string> | null>(null);

export const searchWithoutTab = (search: string) => {
  const params = new URLSearchParams(search);
  params.delete('need_tab');
  return params.toString();
};

export const withOpenNeedTab = (search: string, state: NeedTabsState) => {
  if (state.tabs.length === 0) return search;
  const next = new URLSearchParams(search);
  next.set('need_tab', state.active);
  return next.toString();
};

export function useSelectNeedTab() {
  const store = useStore();
  const setPick = useSetAtom(needTabPickAtom);
  const setSwitching = useSetAtom(needTabSwitchingAtom);
  const { params } = useV2Url();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return useCallback(
    (key: string) => {
      const { active } = store.get(needTabsAtom);
      if (key !== active) tabScrollMemory.leave?.(active);
      const next = new URLSearchParams(window.location.search);
      setPick({ key, search: searchWithoutTab(params.toString()) });
      next.set('need_tab', key);
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}?${next.toString()}`,
      );
      setSwitching(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setSwitching(false), TAB_SWITCH_MS);
    },
    [store, params, setPick, setSwitching],
  );
}

export const activeTabCountAtom = atom((get) => {
  const { tabs, active } = get(needTabsAtom);
  if (active === ALL_RESULTS_TAB) return null;
  return tabs.find((tab) => tab.key === active)?.count ?? null;
});
