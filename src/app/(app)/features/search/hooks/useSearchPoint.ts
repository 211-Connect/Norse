'use client';

import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';

import { useSearchResults } from '../context/search-results-context';
import { searchPointOf } from '../utils/fold-miles';

export function useSearchPoint(): [number, number] | null {
  const { region, typedAddress } = useSearchResults();
  const coords = useSearchParams()?.get('coords');
  return useMemo(
    () => typedAddress?.point ?? (region ? null : searchPointOf(coords)),
    [typedAddress, region, coords],
  );
}
