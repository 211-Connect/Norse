import { atom, useAtomValue, useSetAtom } from 'jotai';
import { useEffect, useMemo } from 'react';

import { openCardIdAtom } from '@/app/(app)/shared/store/map-link';

export const detailsIdOf = (cardId: string) => `${cardId}-details`;

export function useCardOpen(cardId: string) {
  const isOpenAtom = useMemo(
    () => atom((get) => get(openCardIdAtom) === cardId),
    [cardId],
  );
  return [useAtomValue(isOpenAtom), useSetAtom(openCardIdAtom)] as const;
}

export const cardMoreAtom = atom<Record<string, Record<string, boolean>>>({});

export function useReportCardMore(
  cardId: string,
  source: string,
  hasMore: boolean,
) {
  const setCardMore = useSetAtom(cardMoreAtom);
  useEffect(() => {
    setCardMore((all) =>
      all[cardId]?.[source] === hasMore
        ? all
        : { ...all, [cardId]: { ...all[cardId], [source]: hasMore } },
    );
    return () =>
      setCardMore((all) => {
        const { [source]: _removed, ...rest } = all[cardId] ?? {};
        return { ...all, [cardId]: rest };
      });
  }, [cardId, source, hasMore, setCardMore]);
}

export function useCardHasMore(cardId: string) {
  const hasMoreAtom = useMemo(
    () =>
      atom((get) =>
        Object.values(get(cardMoreAtom)[cardId] ?? {}).some(Boolean),
      ),
    [cardId],
  );
  return useAtomValue(hasMoreAtom);
}
