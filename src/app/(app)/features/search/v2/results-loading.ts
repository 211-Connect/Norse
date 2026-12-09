'use client';

import { atom, type PrimitiveAtom, useSetAtom } from 'jotai';
import { useEffect } from 'react';

export const resultsNavigationsAtom = atom(0);

export const newSearchNavigationsAtom = atom(0);

function useReportCount(counter: PrimitiveAtom<number>, isPending: boolean) {
  const setCount = useSetAtom(counter);
  useEffect(() => {
    if (!isPending) return;
    setCount((n) => n + 1);
    return () => setCount((n) => n - 1);
  }, [isPending, setCount]);
}

export function useReportResultsLoading(
  isPending: boolean,
  isNewSearch = false,
) {
  useReportCount(resultsNavigationsAtom, isPending);
  useReportCount(newSearchNavigationsAtom, isPending && isNewSearch);
}
