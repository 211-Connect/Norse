import { atom, useAtomValue, useSetAtom } from 'jotai';
import { useMemo } from 'react';

import { openCardIdAtom } from '@/app/(app)/shared/store/map-link';

export const detailsIdOf = (cardId: string) => `${cardId}-details`;

export function useCardOpen(cardId: string) {
  const isOpenAtom = useMemo(
    () => atom((get) => get(openCardIdAtom) === cardId),
    [cardId],
  );
  return [useAtomValue(isOpenAtom), useSetAtom(openCardIdAtom)] as const;
}
