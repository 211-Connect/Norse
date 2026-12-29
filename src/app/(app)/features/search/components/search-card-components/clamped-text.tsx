'use client';

import {
  type MouseEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/app/(app)/shared/lib/utils';

const LINES = { 3: 'line-clamp-3', 4: 'line-clamp-4' } as const;

export function ClampedText({
  lines,
  subject,
  text,
  testId,
  children,
}: {
  lines: keyof typeof LINES;
  subject: string;
  text: string;
  testId: string;
  children: (clampClassName: string) => ReactNode;
}) {
  const { t } = useTranslation('common');
  const ref = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [cut, setCut] = useState(false);

  useEffect(() => {
    const wrapper = ref.current;
    const clamped = wrapper?.querySelector<HTMLElement>('.card-clamp');
    if (!wrapper || !clamped || expanded) return;
    const measure = () => {
      if (!clamped.clientHeight) return;
      setCut(clamped.scrollHeight > clamped.clientHeight + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(clamped);
    return () => observer.disconnect();
  }, [expanded, text]);

  const toggle = () => setExpanded((open) => !open);
  const clickText = (event: MouseEvent) => {
    if (!cut || (event.target as Element).closest('a, button')) return;
    if (window.getSelection()?.toString()) return;
    toggle();
  };

  return (
    <div ref={ref} data-testid={testId}>
      <div data-own-click={cut || undefined} onClick={clickText}>
        {children(
          cn(
            'card-clamp',
            !expanded && [LINES[lines], 'print:line-clamp-none'],
          ),
        )}
      </div>
      {cut && (
        <button
          type="button"
          data-testid={`${testId}-toggle`}
          className="text-primary min-h-6 text-sm font-semibold underline underline-offset-2 max-md:min-h-11 print:hidden"
          aria-expanded={expanded}
          onClick={toggle}
        >
          {expanded
            ? t('call_to_action.show_less', { defaultValue: 'Show less' })
            : t('call_to_action.show_more', { defaultValue: 'Show more' })}
          <span className="sr-only"> {subject}</span>
        </button>
      )}
    </div>
  );
}
