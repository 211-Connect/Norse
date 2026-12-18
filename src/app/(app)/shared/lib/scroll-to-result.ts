import { HEADER_ID } from '@/app/(app)/shared/lib/constants';
import { QUICK_SCROLL_MS, quickScrollTo } from './quick-scroll';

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

const getStickyOverlap = (scroller: ParentNode) =>
  Math.max(
    0,
    ...Array.from(
      scroller.querySelectorAll<HTMLElement>('[data-sticky-top]'),
      (bar) => {
        const { position, top } = getComputedStyle(bar);
        return position === 'sticky'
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

/** A bar can pin during the scroll, so the position is read once more after it. */
const REALIGN_AFTER_MS = QUICK_SCROLL_MS + 100;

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

    const align = () => {
      const list = result.closest('#search-container');
      if (list && list.scrollHeight > list.clientHeight) {
        const listTop = list.getBoundingClientRect().top;
        quickScrollTo(
          list,
          list.scrollTop +
            result.getBoundingClientRect().top -
            listTop -
            Math.max(getStickyOverlap(list), getPinnedOverlap(list, listTop)) -
            RESULT_SCROLL_GAP_PX,
          instantBeyondPx,
        );
        return;
      }

      quickScrollTo(
        window,
        window.scrollY +
          result.getBoundingClientRect().top -
          Math.max(
            getHeaderOverlap(),
            getStickyOverlap(document),
            getPinnedOverlap(document, 0),
          ) -
          RESULT_SCROLL_GAP_PX,
        instantBeyondPx,
      );
    };
    align();
    setTimeout(() => {
      if (document.querySelector('[data-pinned]')) align();
    }, REALIGN_AFTER_MS);
  });
};
