'use client';

import { useAtomValue } from 'jotai';

import { queryTypeAtom } from '@/app/(app)/shared/store/search';

import { showsSort } from '../utils/sort-options';
import { needTabsAtom, useSelectNeedTab } from '../v2/need-tab-state';
import { useV2Search } from '../v2/use-v2-search';
import { NeedTabs } from './need-tabs';
import { SortSelect } from './sort-select';
import { ToolbarFilterButton } from './toolbar-filter-button';

export function ResultsSortV2() {
  const queryType = useAtomValue(queryTypeAtom);
  const { query } = useV2Search();
  const isV2 = Boolean(query);
  return (
    <>
      {showsSort({ queryType, isV2 }) && <SortSelect isV2={isV2} />}
      <span
        className="bg-control-border h-5 w-px md:hidden"
        aria-hidden="true"
      />
      <ToolbarFilterButton />
    </>
  );
}

export function ResultsTabsRowV2() {
  const { tabs, active } = useAtomValue(needTabsAtom);
  const selectTab = useSelectNeedTab();
  if (tabs.length === 0) return null;
  return (
    <div
      className="bg-background -mx-2.5 flex min-w-0 px-2.5 py-1.5 max-md:hidden lg:sticky lg:top-0 lg:z-10"
      data-testid="need-tabs-row"
    >
      <NeedTabs
        tabs={tabs}
        active={active}
        onSelect={selectTab}
        className="flex-1"
      />
    </div>
  );
}
