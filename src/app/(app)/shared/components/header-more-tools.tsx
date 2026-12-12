'use client';

import { useSetAtom } from 'jotai';
import { Ellipsis, X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { moreToolsSlotAtom } from '../store/more-tools';
import { Button } from './ui/button';

export function HeaderMoreTools({ myStuff }: { myStuff: ReactNode }) {
  const { t } = useTranslation('page-search');
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const setSlot = useSetAtom(moreToolsSlotAtom);

  useEffect(() => setHost(document.body), []);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (
        event instanceof MouseEvent &&
        (root.current?.contains(event.target as Node) ||
          panel.current?.contains(event.target as Node))
      ) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <Button
        type="button"
        variant="outline"
        aria-expanded={open}
        aria-controls={panelId}
        data-testid="header-more-tools"
        className="gap-1"
        onClick={() => setOpen((value) => !value)}
      >
        <Ellipsis className="size-4" aria-hidden="true" />
        {t('more_tools', 'More tools')}
      </Button>
      {host &&
        createPortal(
          <>
            {open && (
              <div
                aria-hidden="true"
                data-testid="header-more-tools-backdrop"
                className="fixed inset-0 z-30 bg-black/40"
                onClick={() => setOpen(false)}
              />
            )}
            <div
              ref={panel}
              id={panelId}
              hidden={!open}
              role="dialog"
              aria-modal="true"
              aria-label={t('more_tools', 'More tools')}
              data-testid="header-more-tools-panel"
              className="bg-card fixed top-1/2 left-1/2 z-40 flex w-72 max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col items-stretch gap-2 rounded-lg border p-3 shadow-2xl [&_button]:w-full [&_button]:justify-start"
            >
              <div className="flex items-center justify-between">
                <span className="text-base font-semibold">
                  {t('more_tools', 'More tools')}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('close', 'Close')}
                  className="size-8 w-8! justify-center!"
                  onClick={() => setOpen(false)}
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </div>
              {myStuff}
              <div
                ref={setSlot}
                className="flex flex-col items-stretch gap-2 empty:hidden"
              />
            </div>
          </>,
          host,
        )}
    </div>
  );
}
