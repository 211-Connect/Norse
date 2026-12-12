import { HEADER_ID } from '@/app/(app)/shared/lib/constants';
import { quickScrollTo } from './quick-scroll';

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

/** How far down the top of a scroller its sticky bars (`data-sticky-top`) reach. */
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

/**
 * Scrolls the list to a result, and tells `onPicked` when the result is on
 * screen to pick. `instantBeyondPx` is how far a scroll may still animate.
 */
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

    const list = result.closest('#search-container');
    if (list && list.scrollHeight > list.clientHeight) {
      quickScrollTo(
        list,
        list.scrollTop +
          result.getBoundingClientRect().top -
          list.getBoundingClientRect().top -
          getStickyOverlap(list) -
          RESULT_SCROLL_GAP_PX,
        instantBeyondPx,
      );
      return;
    }

    quickScrollTo(
      window,
      window.scrollY +
        result.getBoundingClientRect().top -
        Math.max(getHeaderOverlap(), getStickyOverlap(document)) -
        RESULT_SCROLL_GAP_PX,
      instantBeyondPx,
    );
  });
};
