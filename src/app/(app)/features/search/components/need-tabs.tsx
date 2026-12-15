'use client';

import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/app/(app)/shared/lib/utils';
import { TAP_AREA_BELOW_MD_CLASS } from '@/app/(app)/shared/lib/tap-area';

import type { NeedTab } from '../v2/v2-contract';

export function NeedTabsFailedNotice({
  failed,
  className,
}: {
  failed: boolean;
  className?: string;
}) {
  const { t } = useTranslation('page-search');
  if (!failed) return null;
  return (
    <p
      role="status"
      data-testid="need-tabs-failed"
      className={cn('text-muted-foreground text-sm', className)}
    >
      {t('need_tabs_failed', { defaultValue: 'Some tabs could not load' })}
    </p>
  );
}

export function NeedTabs({
  tabs,
  active,
  onSelect,
  className,
}: {
  tabs: readonly NeedTab[];
  active: string;
  onSelect: (key: string) => void;
  className?: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const tab = activeRef.current;
    if (!list || !tab) return;
    const right = tab.offsetLeft + tab.offsetWidth;
    if (tab.offsetLeft < list.scrollLeft) list.scrollLeft = tab.offsetLeft;
    else if (right > list.scrollLeft + list.clientWidth) {
      list.scrollLeft = right - list.clientWidth;
    }
  }, [active]);

  return (
    <div
      ref={listRef}
      role="tablist"
      data-testid="need-tabs"
      className={cn(
        'relative flex min-w-0 gap-1.5 overflow-x-auto [scrollbar-width:none]',
        className,
      )}
    >
      {tabs.map((tab) => {
        const selected = tab.key === active;
        return (
          <button
            key={tab.key}
            ref={selected ? activeRef : undefined}
            type="button"
            role="tab"
            aria-selected={selected}
            className={cn(
              'h-10 shrink-0 rounded-full border px-4 text-sm font-medium whitespace-nowrap',
              TAP_AREA_BELOW_MD_CLASS,
              selected
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-primary text-primary hover:bg-primary/10 bg-transparent',
            )}
            onClick={() => onSelect(tab.key)}
          >
            {tab.count === null ? tab.label : `${tab.label} (${tab.count})`}
          </button>
        );
      })}
    </div>
  );
}
