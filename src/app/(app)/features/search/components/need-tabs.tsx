'use client';

import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';

import type { NeedTab } from '../v2/v2-contract';

export function NeedTabs({
  tabs,
  active,
  pageOnly,
  onSelect,
}: {
  tabs: readonly NeedTab[];
  active: string;
  pageOnly: boolean;
  onSelect: (key: string) => void;
}) {
  const { t } = useTranslation('page-search');
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  }, []);

  return (
    <div className="space-y-1" data-testid="need-tabs">
      <div
        role="tablist"
        className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]"
      >
        {tabs.map((tab) => {
          const selected = tab.key === active;
          return (
            <Button
              key={tab.key}
              ref={selected ? activeRef : undefined}
              type="button"
              role="tab"
              aria-selected={selected}
              variant={selected ? 'default' : 'outline'}
              className={
                selected
                  ? 'h-auto min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold'
                  : 'border-primary text-primary hover:bg-primary/10 hover:text-primary h-auto min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold'
              }
              onClick={() => onSelect(tab.key)}
            >
              {tab.label} ({tab.count})
            </Button>
          );
        })}
      </div>
      {pageOnly && (
        <p className="text-muted-foreground text-xs">
          {t('need_tabs_page_only', {
            defaultValue: 'Counts are for this page of results.',
          })}
        </p>
      )}
    </div>
  );
}
