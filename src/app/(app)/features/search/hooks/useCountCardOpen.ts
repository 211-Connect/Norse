import { atom, useSetAtom } from 'jotai';
import { useEffect } from 'react';

import {
  AnalyticsEvent,
  AnalyticsTools,
  trackEvent,
} from '@/app/(app)/shared/lib/analytics';
import type { ResultType } from '@/app/(app)/shared/store/results';

import { useResourceCardEntry } from '../components/search-card-components/use-resource-card-entry';

const countedCardIdAtom = atom<string | null>(null);

export const countCardOpenAtom = atom(
  null,
  (
    get,
    set,
    {
      cardId,
      isOpen,
      count,
    }: { cardId: string; isOpen: boolean; count: () => void },
  ) => {
    const isCounted = get(countedCardIdAtom) === cardId;
    if (isOpen === isCounted) return;
    set(countedCardIdAtom, isOpen ? cardId : null);
    if (isOpen) count();
  },
);

export function useCountCardOpen(
  result: Pick<ResultType, '_id' | 'id'>,
  isOpen: boolean,
) {
  const entry = useResourceCardEntry();
  const countCardOpen = useSetAtom(countCardOpenAtom);

  useEffect(() => {
    countCardOpen({
      cardId: result._id,
      isOpen,
      count: () =>
        trackEvent(AnalyticsEvent.ResourceDetailsClick, AnalyticsTools.Matomo, {
          resourceId: String(result.id),
          entry,
        }),
    });
  }, [result._id, result.id, isOpen, entry, countCardOpen]);
}
