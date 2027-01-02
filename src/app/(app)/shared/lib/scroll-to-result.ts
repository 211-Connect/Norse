import { HEADER_ID } from '@/app/(app)/shared/lib/constants';
import { QUICK_SCROLL_MS, quickScrollTo } from './quick-scroll';

type Scroller = Element | Window;

/** Space between a result scrolled to and the header above it. */
const RESULT_SCROLL_GAP_PX = 12;

/** How much of the top of the window the header covers: all of it when sticky (per tenant). */
const getHeaderOverlap = () => {
  const header = document.getElementById(HEADER_ID);
  if (!header) return 0;

  const { position } = getComputedStyle(header);
  return position === 'sticky' || position === 'fixed'
    ? header.getBoundingClientRect().height
    : 0;
};

export const getStickyOverlap = (scroller: ParentNode) =>
  Math.max(
    0,
    ...Array.from(
      scroller.querySelectorAll<HTMLElement>('[data-sticky-top]'),
      (bar) => {
        const { position, top } = getComputedStyle(bar);
        return position === 'sticky' || position === 'fixed'
          ? bar.getBoundingClientRect().height + (parseFloat(top) || 0)
          : 0;
      },
    ),
  );

/** A pinned bar is fixed, not sticky: what it covers is its bottom edge. */
const getPinnedOverlap = (scroller: ParentNode, top: number) =>
  Math.max(
    0,
    ...Array.from(
      scroller.querySelectorAll<HTMLElement>('[data-pinned]'),
      (bar) => bar.getBoundingClientRect().bottom - top,
    ),
  );

const aimAt = (result: Element) => {
  const list = result.closest('#search-container');
  if (list && list.scrollHeight > list.clientHeight) {
    const listTop = list.getBoundingClientRect().top;
    const overlap = Math.max(
      getStickyOverlap(list),
      getPinnedOverlap(list, listTop),
    );
    return {
      scroller: list as Scroller,
      overlap,
      coveredTo: listTop + overlap,
      top:
        list.scrollTop +
        result.getBoundingClientRect().top -
        listTop -
        overlap -
        RESULT_SCROLL_GAP_PX,
    };
  }
  const overlap = Math.max(
    getHeaderOverlap(),
    getStickyOverlap(document),
    getPinnedOverlap(document, 0),
  );
  return {
    scroller: window as Scroller,
    overlap,
    coveredTo: overlap,
    top:
      window.scrollY +
      result.getBoundingClientRect().top -
      overlap -
      RESULT_SCROLL_GAP_PX,
  };
};

const reachesAbove = (title: Element, edge: 'top' | 'bottom') =>
  title.getBoundingClientRect()[edge] < aimAt(title).coveredTo;

/** A bar can pin, or grow to its final height, after the scroll starts: the position is read again until then. */
const REALIGN_AFTER_MS = QUICK_SCROLL_MS + 100;
const SETTLE_WINDOW_MS = 1200;

const whileBarsMove = (result: Element) => {
  const startedAt = performance.now();
  let isTakenOver = false;
  const takeOver = () => {
    isTakenOver = true;
  };
  const takeOverEvents = [
    'wheel',
    'touchstart',
    'keydown',
    'pointerdown',
  ] as const;
  const stop = () =>
    takeOverEvents.forEach((e) => window.removeEventListener(e, takeOver));
  takeOverEvents.forEach((e) =>
    window.addEventListener(e, takeOver, { passive: true }),
  );
  const onEachFrame = (realign: () => void) => {
    if (isTakenOver || !result.isConnected) return stop();
    realign();
    if (performance.now() - startedAt < SETTLE_WINDOW_MS)
      requestAnimationFrame(() => onEachFrame(realign));
    else stop();
  };
  return { onEachFrame, stop, isTakenOver: () => isTakenOver };
};

export const keepTitleShown = (result: Element, change: () => void) => {
  const title = result.querySelector('[data-card-title]') ?? result;
  const wasGone = reachesAbove(title, 'bottom');
  change();
  if (wasGone) return;
  whileBarsMove(result).onEachFrame(() => {
    if (!reachesAbove(title, 'top')) return;
    const { scroller, top } = aimAt(result);
    quickScrollTo(scroller, top, 0);
  });
};

/** Scrolls the list to a result, and tells `onPicked` when the result is on screen to pick. */
export const scrollToResult = (
  id: string,
  onPicked: (id: string) => void,
  instantBeyondPx?: number,
) => {
  setTimeout(() => {
    const result = document.getElementById(id);
    if (!result) return;

    const isShown = result.getClientRects().length > 0;
    if (isShown) onPicked(id);

    const first = aimAt(result);
    quickScrollTo(first.scroller, first.top, instantBeyondPx);
    let aimedOverlap = first.overlap;
    const bars = whileBarsMove(result);
    const realignWhenBarsChange = () => {
      const next = aimAt(result);
      if (Math.abs(next.overlap - aimedOverlap) < 1) return;
      aimedOverlap = next.overlap;
      quickScrollTo(next.scroller, next.top, 0);
    };
    setTimeout(() => {
      if (
        bars.isTakenOver() ||
        !document.querySelector('[data-pinned], [data-compact]')
      )
        return bars.stop();
      const late = aimAt(result);
      aimedOverlap = late.overlap;
      quickScrollTo(late.scroller, late.top, 0);
      requestAnimationFrame(() => bars.onEachFrame(realignWhenBarsChange));
    }, REALIGN_AFTER_MS);
  });
};
