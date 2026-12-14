'use client';

import { useAtomValue } from 'jotai';
import dynamic from 'next/dynamic';
import { Ellipsis } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';
import { TAP_AREA_BELOW_MD_CLASS } from '@/app/(app)/shared/lib/tap-area';
import { cn } from '@/app/(app)/shared/lib/utils';

import {
  needTabsAtom,
  needTabsFor,
  searchWithoutTab,
  useSelectNeedTab,
} from '../v2/need-tab-state';
import { useTabScrollMemory } from '../v2/use-tab-scroll-memory';
import { NeedTabs, NeedTabsFailedNotice } from './need-tabs';
import { useV2Url } from '../v2/use-v2-search';

const ResultsSortV2 = dynamic(() =>
  import('./results-sort-v2').then((m) => m.ResultsSortV2),
);

const DIVIDER = 'bg-control-border h-5 w-px shrink-0';

export function ResultsToolbarV2({ tools }: { tools: ReactNode | null }) {
  const { t } = useTranslation('page-search');
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const { params } = useV2Url();
  const { tabs, active, failed } = needTabsFor(
    useAtomValue(needTabsAtom),
    searchWithoutTab(params.toString()),
  );
  const selectTab = useSelectNeedTab();
  useTabScrollMemory();
  return (
    <div
      data-sticky-top
      className="bg-background isolate before:absolute before:inset-0 before:-z-10 before:bg-primary/5 after:absolute after:inset-0 after:-z-10 after:bg-muted/40 -mx-2.5 flex min-w-0 flex-col gap-2 relative border-b px-2.5 py-1.5 shadow-sm lg:sticky lg:-top-2.5 lg:-mt-2.5 lg:z-20"
      data-testid="results-bar"
    >
      <NeedTabsFailedNotice
        failed={failed === true}
        className="max-md:hidden"
      />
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
              'ml-auto shrink-0 gap-1 max-md:size-9 max-md:px-0 xl:h-7',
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
          className="bg-card absolute top-full right-2.5 z-30 flex max-w-[calc(100vw-1.5rem)] flex-wrap items-center justify-end gap-2.5 rounded-lg border p-2 shadow-lg"
        >
          {tools}
        </div>
      )}
    </div>
  );
}
