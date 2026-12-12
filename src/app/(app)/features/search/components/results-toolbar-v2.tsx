'use client';

import { useAtomValue } from 'jotai';
import dynamic from 'next/dynamic';
import { Ellipsis } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';
import { TAP_AREA_BELOW_MD_CLASS } from '@/app/(app)/shared/lib/tap-area';
import { cn } from '@/app/(app)/shared/lib/utils';

import { needTabsAtom, useSelectNeedTab } from '../v2/need-tab-state';
import { useTabScrollMemory } from '../v2/use-tab-scroll-memory';
import { NeedTabs } from './need-tabs';

const ResultsSortV2 = dynamic(() =>
  import('./results-sort-v2').then((m) => m.ResultsSortV2),
);

const DIVIDER = 'bg-control-border h-5 w-px shrink-0';

export function ResultsToolbarV2({ tools }: { tools: ReactNode | null }) {
  const { t } = useTranslation('page-search');
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const { tabs, active } = useAtomValue(needTabsAtom);
  const selectTab = useSelectNeedTab();
  useTabScrollMemory();
  return (
    <div
      className="bg-background -mx-2.5 flex min-w-0 flex-col gap-2 px-2.5 py-1.5 lg:sticky lg:top-0 lg:z-10"
      data-testid="results-bar"
    >
      <div className="flex min-w-0 items-center gap-2">
        <ResultsSortV2 />
        {tabs.length > 0 && (
          <>
            <span className={cn(DIVIDER, 'max-md:hidden')} aria-hidden="true" />
            <div
              className="flex min-w-0 flex-1 max-md:hidden"
              data-testid="need-tabs-row"
            >
              <NeedTabs
                tabs={tabs}
                active={active}
                onSelect={selectTab}
                className="flex-1"
              />
            </div>
          </>
        )}
        {tools !== null && (
          <Button
            type="button"
            variant="outline"
            aria-expanded={open}
            aria-controls={panelId}
            data-testid="more-tools"
            className={cn(
              'ml-auto shrink-0 gap-1 max-md:size-9 max-md:px-0',
              tabs.length > 0 && 'md:ml-0',
              TAP_AREA_BELOW_MD_CLASS,
            )}
            onClick={() => setOpen((value) => !value)}
          >
            <Ellipsis className="size-4" aria-hidden="true" />
            <span className="max-md:sr-only">
              {t('more_tools', 'More tools')}
            </span>
          </Button>
        )}
      </div>
      {tools !== null && (
        <div
          id={panelId}
          hidden={!open}
          data-testid="more-tools-panel"
          className="flex flex-wrap items-center justify-end gap-2.5"
        >
          {tools}
        </div>
      )}
    </div>
  );
}
