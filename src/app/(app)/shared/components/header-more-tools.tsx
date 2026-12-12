'use client';

import { useSetAtom } from 'jotai';
import { Ellipsis } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { moreToolsSlotAtom } from '../store/more-tools';
import { Button } from './ui/button';

export function HeaderMoreTools({ myStuff }: { myStuff: ReactNode }) {
  const { t } = useTranslation('page-search');
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const setSlot = useSetAtom(moreToolsSlotAtom);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (
        event instanceof MouseEvent &&
        root.current?.contains(event.target as Node)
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
      <div
        id={panelId}
        hidden={!open}
        data-testid="header-more-tools-panel"
        className="bg-card absolute top-full right-0 z-30 mt-1 flex w-max flex-col items-stretch gap-2 rounded-md border p-2 shadow-md [&_button]:w-full [&_button]:justify-start"
      >
        {myStuff}
        <div
          ref={setSlot}
          className="flex flex-col items-stretch gap-2 empty:hidden"
        />
      </div>
    </div>
  );
}
