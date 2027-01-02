'use client';

import { useLayoutEffect, useRef } from 'react';

export function FittedText({ whole, short }: { whole: string; short: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const box = ref.current;
    const text = box?.firstChild;
    if (!box || !text) return;
    const fit = () => {
      text.nodeValue = whole;
      if (box.scrollWidth > box.clientWidth) text.nodeValue = short;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box.closest('[data-fit-line]') ?? box);
    return () => observer.disconnect();
  });

  return (
    <span ref={ref} className="block min-w-0 truncate">
      {whole}
    </span>
  );
}
