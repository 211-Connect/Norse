import { type RefObject, useEffect, useRef } from 'react';

import { scrollDistanceTracker } from './scroll-distance';

const GESTURE_EVENTS = ['wheel', 'pointerdown', 'touchmove'] as const;
const GESTURE_SCROLL_WINDOW_MS = 1200;
const CAPTURE = { capture: true, passive: true } as const;

type Options = {
  insideRef: RefObject<HTMLElement | null>;
  keepSelector: string;
  isExpanded: () => boolean;
  onCollapse: () => void;
  scrollLimitPx: number;
};

export function useCollapseOnOutsideInteraction({
  insideRef,
  keepSelector,
  isExpanded,
  onCollapse,
  scrollLimitPx,
}: Options) {
  const latest = useRef({ isExpanded, onCollapse });
  latest.current = { isExpanded, onCollapse };

  useEffect(() => {
    const tracker = scrollDistanceTracker(scrollLimitPx);
    let insideGestureAt = Number.NEGATIVE_INFINITY;
    const isInside = (target: EventTarget | null) =>
      target instanceof Element &&
      Boolean(
        insideRef.current?.contains(target) || target.closest(keepSelector),
      );

    const onGesture = (event: Event) => {
      const inside = isInside(event.target);
      if (inside) insideGestureAt = event.timeStamp;
      else if (latest.current.isExpanded()) latest.current.onCollapse();
    };
    const onScroll = (event: Event) => {
      if (!latest.current.isExpanded()) {
        tracker.seed(document, window.scrollY);
        return;
      }
      const fromInsideGesture =
        event.timeStamp - insideGestureAt < GESTURE_SCROLL_WINDOW_MS;
      if (fromInsideGesture || isInside(event.target)) return;
      const scroller = event.target;
      const position =
        scroller instanceof Element ? scroller.scrollTop : window.scrollY;
      if (tracker.passed(scroller ?? document, position)) {
        latest.current.onCollapse();
      }
    };

    for (const name of GESTURE_EVENTS) {
      document.addEventListener(name, onGesture, CAPTURE);
    }
    document.addEventListener('scroll', onScroll, CAPTURE);
    return () => {
      for (const name of GESTURE_EVENTS) {
        document.removeEventListener(name, onGesture, CAPTURE);
      }
      document.removeEventListener('scroll', onScroll, CAPTURE);
    };
  }, [insideRef, keepSelector, scrollLimitPx]);
}
