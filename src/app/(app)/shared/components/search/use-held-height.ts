import { type RefObject, useEffect } from 'react';

export function useHeldHeight(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const form = ref.current;
    const release = () => form?.style.removeProperty('height');
    const hold = (event: PointerEvent) => {
      if (!form?.contains(document.activeElement)) return;
      if (form.contains(event.target as Node)) return;
      form.style.height = `${form.offsetHeight}px`;
      document.addEventListener('click', release, { once: true });
      document.addEventListener('pointercancel', release, { once: true });
    };
    document.addEventListener('pointerdown', hold, true);
    form?.addEventListener('focusin', release);
    return () => {
      document.removeEventListener('pointerdown', hold, true);
      form?.removeEventListener('focusin', release);
    };
  }, [ref]);
}
