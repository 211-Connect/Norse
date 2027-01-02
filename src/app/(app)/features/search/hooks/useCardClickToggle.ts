import type { MouseEvent } from 'react';

import { keepInPlace } from '../utils/keep-in-place';
import { useCardOpen } from './useCardOpen';

const OWN_CONTROLS =
  'a, button, input, select, textarea, label, summary, [role="button"], [role="dialog"], [data-own-click]';

export function useCardClickToggle(cardId: string) {
  const [isOpen, setOpenCardId] = useCardOpen(cardId);

  return (event: MouseEvent<HTMLElement>) => {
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
