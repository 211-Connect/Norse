'use client';

import { useAtomValue } from 'jotai';

import { queryTypeAtom } from '@/app/(app)/shared/store/search';

import { showsSort } from '../utils/sort-options';
import { useV2Search } from '../v2/use-v2-search';
import { SortSelect } from './sort-select';

export function ResultsSortV2({ asList = false }: { asList?: boolean }) {
  const queryType = useAtomValue(queryTypeAtom);
  const { query } = useV2Search();
  const isV2 = Boolean(query);
  return (
    <>
      {showsSort({ queryType, isV2 }) && (
        <SortSelect isV2={isV2} asList={asList} />
      )}
    </>
  );
}
