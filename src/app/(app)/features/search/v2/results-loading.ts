'use client';

import { atom, useSetAtom } from 'jotai';
import { useEffect } from 'react';

export const resultsNavigationsAtom = atom(0);

export function useReportResultsLoading(isPending: boolean) {
  const setNavigations = useSetAtom(resultsNavigationsAtom);
  useEffect(() => {
    if (!isPending) return;
    setNavigations((n) => n + 1);
    return () => setNavigations((n) => n - 1);
  }, [isPending, setNavigations]);
}
