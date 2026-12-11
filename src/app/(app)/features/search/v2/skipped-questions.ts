import { atom, useAtomValue, useSetAtom } from 'jotai';
import { useCallback } from 'react';

type Skipped = { query: string; ids: readonly string[] };

const skippedAtom = atom<Skipped>({ query: '', ids: [] });

export const skippedFor = (state: Skipped, query: string): readonly string[] =>
  state.query === query ? state.ids : [];

export function useSkippedQuestions(query: string | null | undefined) {
  const state = useAtomValue(skippedAtom);
  const setState = useSetAtom(skippedAtom);
  const text = query ?? '';
  const skip = useCallback(
    (id: string) =>
      setState((prev) => ({
        query: text,
        ids: [...new Set([...skippedFor(prev, text), id])],
      })),
    [setState, text],
  );
  return { skipped: skippedFor(state, text), skip };
}
