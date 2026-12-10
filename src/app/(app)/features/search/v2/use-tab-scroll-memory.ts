'use client';

import { useAtomValue } from 'jotai';
import { useEffect, useRef, type RefObject } from 'react';

import { needTabsAtom, TAB_SWITCH_MS } from './need-tab-state';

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
  const { active } = useAtomValue(needTabsAtom);
  const saved = useRef(new Map<string, number>());
  const current = useRef(active);
  const settling = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    const remember = () => {
      if (!settling.current)
        saved.current.set(current.current, positionOf(section.current));
    };
    window.addEventListener('scroll', remember, { passive: true });
    const element = section.current;
    element?.addEventListener('scroll', remember, { passive: true });
    return () => {
      window.removeEventListener('scroll', remember);
      element?.removeEventListener('scroll', remember);
    };
  }, [enabled, section]);

  useEffect(() => {
    if (!enabled || current.current === active) return;
    current.current = active;
    settling.current = true;
    const timer = setTimeout(() => {
      scrollToPosition(section.current, saved.current.get(active) ?? 0);
      settling.current = false;
    }, TAB_SWITCH_MS + 60);
    return () => {
      clearTimeout(timer);
      settling.current = false;
    };
  }, [active, enabled, section]);
}
