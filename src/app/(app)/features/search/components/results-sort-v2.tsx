'use client';

import { useAtomValue } from 'jotai';

import { queryTypeAtom } from '@/app/(app)/shared/store/search';

import { showsSort } from '../utils/sort-options';
import { useV2Search } from '../v2/use-v2-search';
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
        className="bg-control-border h-5 w-px shrink-0 md:hidden"
        aria-hidden="true"
      />
      <ToolbarFilterButton />
    </>
  );
}
