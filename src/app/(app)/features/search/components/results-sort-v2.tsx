'use client';

import { useAtomValue } from 'jotai';

import { queryTypeAtom } from '@/app/(app)/shared/store/search';

import { showsSort } from '../utils/sort-options';
import { useV2Search } from '../v2/use-v2-search';
import { RadiusSelect } from './radius-select';
import { SortSelect } from './sort-select';

export function ResultsSortV2() {
  const queryType = useAtomValue(queryTypeAtom);
  const { query } = useV2Search();
  const isV2 = Boolean(query);
  if (!showsSort({ queryType, isV2 })) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <SortSelect isV2={isV2} />
      <RadiusSelect />
    </div>
  );
}
