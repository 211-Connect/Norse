import { quickScrollTo } from '@/app/(app)/shared/lib/quick-scroll';

const SCROLL_MARGIN_PX = 8;

const scrolls = (element: Element) => {
  const { overflowY } = getComputedStyle(element);
  return (
    (overflowY === 'auto' || overflowY === 'scroll') &&
    element.scrollHeight > element.clientHeight
  );
};

/**
 * After an answer, the next question starts at its top: inner option lists go back to their start,
 * and any scroller that has moved the question out of view brings it back.
 */
export function scrollToQuestionTop(holder: HTMLElement | null) {
  if (!holder) return;

  for (const element of [holder, ...holder.querySelectorAll('*')]) {
    if (element.scrollTop > 0 && scrolls(element)) quickScrollTo(element, 0);
  }

  for (
    let ancestor = holder.parentElement;
    ancestor;
    ancestor = ancestor.parentElement
  ) {
    if (!scrolls(ancestor)) continue;
    const offset =
      holder.getBoundingClientRect().top - ancestor.getBoundingClientRect().top;
    if (offset < 0) {
      quickScrollTo(ancestor, ancestor.scrollTop + offset - SCROLL_MARGIN_PX);
    }
  }

  const offset = holder.getBoundingClientRect().top;
  if (offset < 0) {
    quickScrollTo(window, window.scrollY + offset - SCROLL_MARGIN_PX);
  }
}
