import { atom, useAtomValue, useSetAtom } from 'jotai';
import { useMemo } from 'react';

import {
  openCardIdAtom,
  openPinPlaceAtom,
} from '@/app/(app)/shared/store/map-link';

import { useAlwaysOpenCard } from '../components/search-card-components/compact-card-context';

export const detailsIdOf = (cardId: string) => `${cardId}-details`;

export function useCardOpen(cardId: string) {
  const isOpenAtom = useMemo(
    () => atom((get) => get(openCardIdAtom) === cardId),
    [cardId],
  );
  const isAlwaysOpen = useAlwaysOpenCard();
  const isOpenedByPerson = useAtomValue(isOpenAtom);
  return [
    isAlwaysOpen || isOpenedByPerson,
    useSetAtom(openCardIdAtom),
  ] as const;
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
