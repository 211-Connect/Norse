'use client';

import { RefObject, useEffect, useRef } from 'react';

import {
  PRELOAD_CLICK_PENDING_ATTR,
  PRELOAD_CLICK_READY_ATTR,
} from './preload-click';

/**
 * Once mounted, marks the button ready (the inline script stops recording
 * clicks on it) and, if it was clicked before hydration, calls `onClick`.
 */
export function usePreloadClick(
  ref: RefObject<HTMLElement | null>,
  onClick: () => void,
) {
  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    element.setAttribute(PRELOAD_CLICK_READY_ATTR, '');

    if (!element.hasAttribute(PRELOAD_CLICK_PENDING_ATTR)) return;

    element.removeAttribute(PRELOAD_CLICK_PENDING_ATTR);
    element.removeAttribute('aria-busy');
    onClickRef.current();
  }, [ref]);
}
