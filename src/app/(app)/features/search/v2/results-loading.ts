'use client';

import { atom, type PrimitiveAtom, useSetAtom } from 'jotai';
import { useEffect, useState } from 'react';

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

export const ANSWER_SKELETON_DELAY_MS = 300;

export function showsWaitSkeleton(waiting: boolean, waitedMs: number) {
  return waiting && waitedMs >= ANSWER_SKELETON_DELAY_MS;
}

export function useWaitSkeleton(waiting: boolean) {
  const [elapsed, setElapsed] = useState(false);
  useEffect(() => {
    if (!waiting) {
      setElapsed(false);
      return;
    }
    const timer = setTimeout(() => setElapsed(true), ANSWER_SKELETON_DELAY_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  return showsWaitSkeleton(waiting, elapsed ? ANSWER_SKELETON_DELAY_MS : 0);
}
