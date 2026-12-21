import type { MouseEvent } from 'react';

import { keepInPlace } from '../utils/keep-in-place';
import { useCardHasMore, useCardOpen } from './useCardOpen';

const OWN_CONTROLS =
  'a, button, input, select, textarea, label, summary, [role="button"], [role="dialog"]';

export function useCardClickToggle(cardId: string) {
  const [isOpen, setOpenCardId] = useCardOpen(cardId);
  const hasMore = useCardHasMore(cardId);

  return (event: MouseEvent<HTMLElement>) => {
    if (!hasMore && !isOpen) return;
    const card = event.currentTarget;
    const target = event.target as Element;
    if (!card.contains(target)) return;
    if (target.closest(OWN_CONTROLS)) return;
    if (window.getSelection()?.toString()) return;
    keepInPlace(
      card,
      () => card.getBoundingClientRect().top,
      () => setOpenCardId(isOpen ? null : cardId),
    );
  };
}
