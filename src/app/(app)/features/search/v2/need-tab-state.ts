'use client';

import { atom, useSetAtom, useStore } from 'jotai';
import { useCallback, useEffect, useRef } from 'react';

import type { NeedTab } from './v2-contract';

export const TAB_SWITCH_MS = 250;

export const needTabsAtom = atom<{
  tabs: NeedTab[];
  active: string;
  holdsOwnHits?: boolean;
}>({
  tabs: [],
  active: 'all',
});

export const ownHitsTabAtom = atom((get) => {
  const { active, holdsOwnHits } = get(needTabsAtom);
  return holdsOwnHits === true ? active : null;
});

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

export function useSelectNeedTab() {
  const store = useStore();
  const setPick = useSetAtom(needTabPickAtom);
  const setSwitching = useSetAtom(needTabSwitchingAtom);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return useCallback(
    (key: string) => {
      tabScrollMemory.leave?.(store.get(needTabsAtom).active);
      const next = new URLSearchParams(window.location.search);
      setPick({ key, search: searchWithoutTab(window.location.search) });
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
    [store, setPick, setSwitching],
  );
}

export const activeTabCountAtom = atom((get) => {
  const { tabs, active } = get(needTabsAtom);
  if (active === 'all') return null;
  return tabs.find((tab) => tab.key === active)?.count ?? null;
});
