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

/** Scrolls the list to a result, and tells `onPicked` when the result is on screen to pick. */
export const scrollToResult = (id: string, onPicked: (id: string) => void) => {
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
          RESULT_SCROLL_GAP_PX,
      );
      return;
    }

    quickScrollTo(
      window,
      window.scrollY +
        result.getBoundingClientRect().top -
        getHeaderOverlap() -
        RESULT_SCROLL_GAP_PX,
    );
  });
};
