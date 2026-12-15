'use client';

import { useAtomValue } from 'jotai';
import dynamic from 'next/dynamic';
import { type ReactNode } from 'react';

import {
  needTabsAtom,
  needTabsFor,
  searchWithoutTab,
  useSelectNeedTab,
} from '../v2/need-tab-state';
import { useTabScrollMemory } from '../v2/use-tab-scroll-memory';
import { NeedTabsFailedNotice } from './need-tabs';
import { useV2Url } from '../v2/use-v2-search';
import { MatchesSelect } from './matches-select';

const ResultsSortV2 = dynamic(() =>
  import('./results-sort-v2').then((m) => m.ResultsSortV2),
);

export function ResultsToolbarV2({ tools }: { tools: ReactNode }) {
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
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
        <ResultsSortV2 />
        {tabs.length > 0 && (
          <MatchesSelect tabs={tabs} active={active} onSelect={selectTab} />
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1.5 md:gap-2">
          {tools}
        </div>
      </div>
    </div>
  );
}
