'use client';

import { useTranslation } from 'react-i18next';

import type { ResultType } from '@/app/(app)/shared/store/results';

import { milesFrom } from '../utils/fold-miles';
import { useSearchPoint } from './useSearchPoint';

export function useDistanceOf() {
  const { t } = useTranslation('page-search');
  const searchPoint = useSearchPoint();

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
