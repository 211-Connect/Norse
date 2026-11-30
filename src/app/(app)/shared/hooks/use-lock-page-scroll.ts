'use client';

import { useEffect } from 'react';

export function useLockPageScroll(active = true) {
  useEffect(() => {
    if (!active) return;
    const html = document.documentElement;
    const before = [html.style.overflow, document.body.style.overflow];
    html.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    const block = (event: Event) => {
      const target = event.target as Element | null;
      if (!target?.closest?.('[role="dialog"]')) event.preventDefault();
    };
    document.addEventListener('wheel', block, { passive: false });
    document.addEventListener('touchmove', block, { passive: false });
    return () => {
      html.style.overflow = before[0];
      document.body.style.overflow = before[1];
      document.removeEventListener('wheel', block);
      document.removeEventListener('touchmove', block);
    };
  }, [active]);
}
