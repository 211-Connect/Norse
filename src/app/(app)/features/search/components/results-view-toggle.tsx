'use client';

import { useAtom, useSetAtom } from 'jotai';
import { List, Map as MapIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/app/(app)/shared/lib/utils';
import { resultsViewAtom } from '@/app/(app)/shared/store/results';

import { useSearchResults } from '../context/search-results-context';
import { viewToggleSlotAtom } from '../v2/desktop-slots';

const EXIT_GAP_PX = 8;

const VIEWS = [
  { id: 'list', labelKey: 'v2_view_list', label: 'List', Icon: List },
  { id: 'map', labelKey: 'v2_view_map', label: 'Map', Icon: MapIcon },
] as const;

export function ResultsViewToggle() {
  const { t } = useTranslation('common');
  const [view, setView] = useAtom(resultsViewAtom);
  const { results } = useSearchResults();
  const listScroll = useRef(0);
  const setSlot = useSetAtom(viewToggleSlotAtom);

  const shown = results.length > 0;
  const [exitRight, setExitRight] = useState(0);
  useEffect(() => {
    const exit = document.querySelector<HTMLElement>(
      '[data-testid="quick-exit-floating"]',
    );
    if (!shown || !exit) return;
    const measure = () => {
      const box = exit.getBoundingClientRect();
      setExitRight(box.width ? box.right + EXIT_GAP_PX : 0);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(exit);
    return () => observer.disconnect();
  }, [shown]);

  if (!shown) return null;

  const choose = (next: typeof view) => {
    if (next === view) return;
    if (next === 'map') listScroll.current = window.scrollY;
    setView(next);
    if (next === 'list') {
      requestAnimationFrame(() => window.scrollTo(0, listScroll.current));
    }
  };

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-[calc(max(0.5rem,env(safe-area-inset-bottom))+3.75rem)] border-t bg-white lg:hidden print:hidden"
        data-testid="phone-bottom-bar"
      />
      <div
        role="group"
        aria-label={t('v2_show_results_as', 'Show results as')}
        className="fixed right-4 bottom-[max(0.5rem,env(safe-area-inset-bottom))] left-4 z-30 flex gap-2 lg:hidden print:hidden"
        style={{ left: exitRight || undefined }}
        data-testid="results-view-toggle"
      >
        {VIEWS.map(({ id, labelKey, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            className={cn(
              'border-primary flex h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 text-base font-semibold',
              view === id
                ? 'bg-primary text-primary-foreground'
                : 'text-primary bg-white',
            )}
            onClick={() => choose(id)}
          >
            <Icon className="size-5" aria-hidden="true" />
            {t(labelKey, label)}
          </button>
        ))}
        {view === 'list' && <div ref={setSlot} className="contents" />}
      </div>
    </>
  );
}
