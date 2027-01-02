import { type RefObject, useEffect } from 'react';

const ROW_SELECTOR = '[data-held-with-search]';

export function useHoldHeightDuringOutsideClick(
  ref: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    const form = ref.current;
    if (!form) return;
    let frame = 0;
    let pressed = false;
    const row = form.closest<HTMLElement>(ROW_SELECTOR);
    const held = row ? [form, row] : [form];
    const focusedHeights = new Map<HTMLElement, number>();
    const hasFocus = () => form.contains(document.activeElement);
    const observer = new ResizeObserver(() => {
      if (!hasFocus()) return;
      for (const element of held) {
        focusedHeights.set(element, element.getBoundingClientRect().height);
      }
    });
    for (const element of held) observer.observe(element);
    const pin = () => {
      cancelAnimationFrame(frame);
      for (const element of held) {
        element.style.transition = 'none';
        element.style.height = `${focusedHeights.get(element) || element.offsetHeight}px`;
      }
      void form.offsetHeight;
    };
    const release = () => {
      for (const element of held) {
        element.style.removeProperty('transition');
        element.style.removeProperty('height');
      }
    };
    const releaseNextFrames = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          if (!pressed) release();
        });
      });
    };
    const endPress = () => {
      pressed = false;
      releaseNextFrames();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!hasFocus() || form.contains(event.target as Node)) return;
      pressed = true;
      pin();
      document.addEventListener('click', endPress, { once: true });
      document.addEventListener('pointercancel', endPress, { once: true });
    };
    const onFocusOut = (event: FocusEvent) => {
      if (pressed || form.contains(event.relatedTarget as Node | null)) return;
      pin();
      releaseNextFrames();
    };
    const onFocusIn = () => {
      cancelAnimationFrame(frame);
      release();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    form.addEventListener('focusout', onFocusOut, true);
    form.addEventListener('focusin', onFocusIn);
    return () => {
      cancelAnimationFrame(frame);
      release();
      observer.disconnect();
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('click', endPress);
      document.removeEventListener('pointercancel', endPress);
      form.removeEventListener('focusout', onFocusOut, true);
      form.removeEventListener('focusin', onFocusIn);
    };
  }, [ref]);
}
