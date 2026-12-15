import { type RefObject, useEffect } from 'react';

export function useHeldHeight(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const form = ref.current;
    if (!form) return;
    let frame = 0;
    let pressed = false;
    let focusedHeight = 0;
    const hasFocus = () => form.contains(document.activeElement);
    const observer = new ResizeObserver(() => {
      if (hasFocus()) focusedHeight = form.getBoundingClientRect().height;
    });
    observer.observe(form);
    const pin = () => {
      cancelAnimationFrame(frame);
      form.style.transition = 'none';
      form.style.height = `${focusedHeight || form.offsetHeight}px`;
      void form.offsetHeight;
    };
    const release = () => {
      form.style.removeProperty('transition');
      form.style.removeProperty('height');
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
      observer.disconnect();
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('click', endPress);
      document.removeEventListener('pointercancel', endPress);
      form.removeEventListener('focusout', onFocusOut, true);
      form.removeEventListener('focusin', onFocusIn);
    };
  }, [ref]);
}
