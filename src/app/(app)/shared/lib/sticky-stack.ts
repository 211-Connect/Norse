import { HEADER_ID } from './constants';

export const STICKY_SEARCH_SELECTOR = '[data-sticky-search]';

export const searchBarSticks = (formTop: number, headerBottom: number) =>
  formTop < headerBottom;

export const stackBottom = (headerBottom: number, barHeight: number) =>
  Math.max(headerBottom, 0) + barHeight;

export type QuestionDock = 'flow' | 'docked' | 'pinned';

export function questionDock(
  box: { top: number; bottom: number },
  line: number,
  slimHeight: number,
): QuestionDock {
  if (box.top >= line) return 'flow';
  return box.bottom - line > slimHeight ? 'docked' : 'pinned';
}

export const headerBottom = () =>
  Math.max(
    document.getElementById(HEADER_ID)?.getBoundingClientRect().bottom ?? 0,
    0,
  );

export const phoneStackBottom = () =>
  stackBottom(
    headerBottom(),
    document.querySelector<HTMLElement>(STICKY_SEARCH_SELECTOR)?.offsetHeight ??
      0,
  );
