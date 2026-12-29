'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';

import type { ResultType } from '@/app/(app)/shared/store/results';

import { useSearchResults } from '../context/search-results-context';
import { milesFrom, searchPointOf } from '../utils/fold-miles';

export function useDistanceOf() {
  const { t } = useTranslation('page-search');
  const { region } = useSearchResults();
  const params = useSearchParams();
  const searchPoint = region
    ? null
    : searchPointOf(params?.get('coords') ?? null);

  return (result: ResultType) => {
    const miles = milesFrom(searchPoint, result);
    return miles === undefined
      ? undefined
      : t('fold_miles', {
          miles: miles.toFixed(1),
          defaultValue: '{{miles}} mi',
        });
  };
}
