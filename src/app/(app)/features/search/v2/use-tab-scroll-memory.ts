'use client';

import { useAtomValue } from 'jotai';
import { useEffect, useRef } from 'react';

import {
  activeNeedTabAtom,
  tabScrollMemory,
  TAB_SWITCH_MS,
} from './need-tab-state';

const RESULTS_COLUMN_ID = 'search-container';

const columnOf = () => {
  const section = document.getElementById(RESULTS_COLUMN_ID);
  return section && section.scrollHeight > section.clientHeight
    ? section
    : null;
};

const positionOf = () => columnOf()?.scrollTop ?? window.scrollY;

const scrollToPosition = (top: number) => {
  const column = columnOf();
  if (column) column.scrollTop = top;
  else window.scrollTo(0, top);
};

export function useTabScrollMemory() {
  const active = useAtomValue(activeNeedTabAtom);
  const saved = useRef(new Map<string, number>());
  const current = useRef(active);
  const pickedByPerson = useRef(false);

  useEffect(() => {
    tabScrollMemory.leave = (key) => {
      pickedByPerson.current = true;
      saved.current.set(key, positionOf());
    };
    return () => {
      tabScrollMemory.leave = null;
    };
  }, []);

  useEffect(() => {
    if (current.current === active) return;
    current.current = active;
    if (!pickedByPerson.current) return;
    pickedByPerson.current = false;
    const timer = setTimeout(
      () => scrollToPosition(saved.current.get(active) ?? 0),
      TAB_SWITCH_MS + 60,
    );
    return () => clearTimeout(timer);
  }, [active]);
}
