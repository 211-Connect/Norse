import type { MouseEvent } from 'react';

import { keepInPlace } from '../utils/keep-in-place';
import { useCardOpen } from './useCardOpen';

const OWN_CONTROLS =
  'a, button, input, select, textarea, label, [role="button"], [role="dialog"]';

export function useCardClickOpen(cardId: string) {
  const [isOpen, setOpenCardId] = useCardOpen(cardId);

  return (event: MouseEvent<HTMLElement>) => {
    const card = event.currentTarget;
    const target = event.target as Element;
    if (isOpen || !card.contains(target)) return;
    if (target.closest(OWN_CONTROLS)) return;
    if (window.getSelection()?.toString()) return;
    keepInPlace(
      card,
      () => card.getBoundingClientRect().top,
      () => setOpenCardId(cardId),
    );
  };
}
