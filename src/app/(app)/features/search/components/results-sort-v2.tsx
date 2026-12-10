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
  const { tabs, active } = useAtomValue(needTabsAtom);
  const selectTab = useSelectNeedTab();
  const isV2 = Boolean(query);
  return (
    <div className="flex max-w-full min-w-0 items-center gap-2 md:contents">
      {tabs.length > 0 && (
        <NeedTabs
          tabs={tabs}
          active={active}
          onSelect={selectTab}
          className="max-md:hidden md:order-last md:basis-full"
        />
      )}
      <div className="flex items-center gap-2 md:gap-2.5">
        {showsSort({ queryType, isV2 }) && <SortSelect isV2={isV2} />}
        <ToolbarFilterButton />
      </div>
    </div>
  );
}
