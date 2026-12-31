import { atom, useAtomValue, useSetAtom } from 'jotai';
import { useEffect, useId, useMemo } from 'react';

import {
  openCardIdAtom,
  openPinPlaceAtom,
} from '@/app/(app)/shared/store/map-link';

export const detailsIdOf = (cardId: string) => `${cardId}-details`;

export function useCardOpen(cardId: string) {
  const isOpenAtom = useMemo(
    () => atom((get) => get(openCardIdAtom) === cardId),
    [cardId],
  );
  return [useAtomValue(isOpenAtom), useSetAtom(openCardIdAtom)] as const;
}

/** The pin that opened the card: another address of its service is another pin. */
export function useOpeningPin(cardId: string) {
  const openingPinAtom = useMemo(
    () =>
      atom((get) =>
        get(openCardIdAtom) === cardId ? get(openPinPlaceAtom)?.join() : null,
      ),
    [cardId],
  );
  return useAtomValue(openingPinAtom);
}

export const cardMoreAtom = atom<Record<string, Record<string, boolean>>>({});

export function useReportCardMore(
  cardId: string,
  source: string,
  hasMore: boolean,
) {
  const setCardMore = useSetAtom(cardMoreAtom);
  const report = `${source}:${useId()}`;
  useEffect(() => {
    setCardMore((all) =>
      all[cardId]?.[report] === hasMore
        ? all
        : { ...all, [cardId]: { ...all[cardId], [report]: hasMore } },
    );
    return () =>
      setCardMore((all) => {
        const { [report]: _removed, ...rest } = all[cardId] ?? {};
        return { ...all, [cardId]: rest };
      });
  }, [cardId, report, hasMore, setCardMore]);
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
