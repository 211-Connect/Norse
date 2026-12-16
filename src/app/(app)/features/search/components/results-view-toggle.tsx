'use client';

import { useAtom } from 'jotai';
import { List, Map as MapIcon } from 'lucide-react';
import { useRef } from 'react';

import { cn } from '@/app/(app)/shared/lib/utils';
import { resultsViewAtom } from '@/app/(app)/shared/store/results';

import { useSearchResults } from '../context/search-results-context';

const VIEWS = [
  { id: 'list', label: 'List', Icon: List },
  { id: 'map', label: 'Map', Icon: MapIcon },
] as const;

export function ResultsViewToggle() {
  const [view, setView] = useAtom(resultsViewAtom);
  const { results } = useSearchResults();
  const listScroll = useRef(0);

  if (results.length === 0) return null;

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
      {view === 'list' && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-[calc(max(1rem,env(safe-area-inset-bottom))+4.4rem)] border-t-2 border-slate-300 bg-slate-100 shadow-[0_-4px_12px_rgba(0,0,0,0.12)] md:hidden print:hidden"
          data-testid="phone-bottom-bar"
        />
      )}
      <div
        role="group"
        aria-label="Show results as"
        className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex gap-1 rounded-lg border-2 border-primary bg-white p-0.5 shadow-lg md:hidden print:hidden"
        data-testid="results-view-toggle"
      >
        {VIEWS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            className={cn(
              'flex min-h-12 cursor-pointer items-center gap-1.5 rounded-md px-3 text-base font-semibold min-[23rem]:px-5',
              view === id
                ? 'bg-primary text-primary-foreground'
                : 'bg-primary/10 text-foreground',
            )}
            onClick={() => choose(id)}
          >
            <Icon className="size-5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
    </>
  );
}
