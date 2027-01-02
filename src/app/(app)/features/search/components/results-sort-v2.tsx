'use client';

import { useAtomValue } from 'jotai';

import { queryTypeAtom } from '@/app/(app)/shared/store/search';

import { showsSort, serverSortInsteadOfRelevance } from '../utils/sort-options';
import { useV2Search, useV2Url, v2CallString } from '../v2/use-v2-search';
import { SortSelect } from './sort-select';

export function ResultsSortV2({ asList = false }: { asList?: boolean }) {
  const queryType = useAtomValue(queryTypeAtom);
  const { active: isV2, data } = useV2Search();
  const { params } = useV2Url();
  const textless = isV2
    ? serverSortInsteadOfRelevance(
        new URLSearchParams(v2CallString(params)),
        data?.search.hits.hits,
      )
    : null;
  return (
    <>
      {showsSort({ queryType, isV2 }) && (
        <SortSelect isV2={isV2} textless={textless} asList={asList} />
      )}
    </>
  );
}
