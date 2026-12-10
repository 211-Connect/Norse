'use client';

import { useAtomValue } from 'jotai';
import { useEffect, useRef, type RefObject } from 'react';

import {
  activeNeedTabAtom,
  tabScrollMemory,
  TAB_SWITCH_MS,
} from './need-tab-state';

const scrollerOf = (section: HTMLElement | null) =>
  section && section.scrollHeight > section.clientHeight ? section : null;

const positionOf = (section: HTMLElement | null) =>
  scrollerOf(section)?.scrollTop ?? window.scrollY;

const scrollToPosition = (section: HTMLElement | null, top: number) => {
  const scroller = scrollerOf(section);
  if (scroller) scroller.scrollTop = top;
  else window.scrollTo(0, top);
};

export function useTabScrollMemory(
  section: RefObject<HTMLElement | null>,
  enabled: boolean,
) {
  const active = useAtomValue(activeNeedTabAtom);
  const saved = useRef(new Map<string, number>());
  const current = useRef(active);

  useEffect(() => {
    if (!enabled) return;
    tabScrollMemory.leave = (key) =>
      saved.current.set(key, positionOf(section.current));
    return () => {
      tabScrollMemory.leave = null;
    };
  }, [enabled, section]);

  useEffect(() => {
    if (!enabled || current.current === active) return;
    current.current = active;
    const timer = setTimeout(
      () => scrollToPosition(section.current, saved.current.get(active) ?? 0),
      TAB_SWITCH_MS + 60,
    );
    return () => clearTimeout(timer);
  }, [active, enabled, section]);
}
