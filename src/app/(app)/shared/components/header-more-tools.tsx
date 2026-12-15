'use client';

import { useSetAtom } from 'jotai';
import { Ellipsis } from 'lucide-react';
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
  const setSlot = useSetAtom(moreToolsSlotAtom);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [anchor, setAnchor] = useState({ top: 0, right: 0 });

  useEffect(() => setHost(document.body), []);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const box = root.current?.getBoundingClientRect();
      if (!box) return;
      setAnchor({
        top: box.bottom + 4,
        right: Math.max(document.documentElement.clientWidth - box.right, 8),
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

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
          <div
            ref={panel}
            id={panelId}
            hidden={!open}
            role="group"
            aria-label={t('more_tools', 'More tools')}
            data-testid="header-more-tools-panel"
            style={{ top: anchor.top, right: anchor.right }}
            className="bg-card fixed z-40 flex w-64 max-w-[calc(100vw-1.5rem)] flex-col items-stretch gap-2 rounded-lg border p-2 shadow-lg [&_button]:w-full [&_button]:justify-start"
          >
            {myStuff}
            <div
              ref={setSlot}
              className="flex flex-col items-stretch gap-2 empty:hidden"
            />
          </div>,
          host,
        )}
    </div>
  );
}
