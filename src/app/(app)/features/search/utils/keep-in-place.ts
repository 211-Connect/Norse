import { flushSync } from 'react-dom';

const scrollParentOf = (element: Element): Element => {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    const scrolls = overflowY === 'auto' || overflowY === 'scroll';
    if (scrolls && node.scrollHeight > node.clientHeight) return node;
  }
  return document.scrollingElement ?? document.documentElement;
};

export function keepInPlace(
  element: Element,
  measure: () => number,
  change: () => void,
) {
  const scroller = scrollParentOf(element);
  const before = measure();
  flushSync(change);
  const moved = measure() - before;
  if (moved) scroller.scrollTop += moved;
}
