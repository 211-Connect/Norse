import { type RefObject, useEffect, useState } from 'react';

import { UPRIGHT_TABLET_QUERY } from '@/app/(app)/shared/lib/tablet-header';

const COMPACT_ROW_PX = 61;

export function useCompactToolbar(
  shellRef: RefObject<HTMLElement | null>,
  rowRef: RefObject<HTMLElement | null>,
) {
  const [fullHeight, setFullHeight] = useState<number>();

  useEffect(() => {
    const upright = window.matchMedia(UPRIGHT_TABLET_QUERY);
    const read = () => {
      const shell = shellRef.current;
      const row = rowRef.current;
      if (!shell || !row) return;
      const top = shell.getBoundingClientRect().top;
      setFullHeight((known) => {
        const full = known || row.offsetHeight;
        const passed = full > 0 && top <= COMPACT_ROW_PX - full;
        return upright.matches && passed ? full : undefined;
      });
    };
    let frame = 0;
    const remeasure = () => {
      setFullHeight(undefined);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    };
    read();
    window.addEventListener('scroll', read, { passive: true });
    window.addEventListener('resize', remeasure);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', read);
      window.removeEventListener('resize', remeasure);
    };
  }, [shellRef, rowRef]);

  return fullHeight;
}
