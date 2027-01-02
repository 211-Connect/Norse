import { useEffect, useRef } from 'react';

import { useAlwaysOpenCard } from '../components/search-card-components/compact-card-context';
import { useCardOpen, useOpeningPin } from './useCardOpen';

const DRAG_PX = 5;
const KEEPS_CARD_OPEN =
  '[role="dialog"], [role="menu"], [role="tooltip"], .maplibregl-popup, .maplibregl-control-container, [data-testid="map-zoom-controls"]';

export function useCloseOnClickAway(cardId: string) {
  const [isOpen, setOpenCardId] = useCardOpen(cardId);
  const canClose = !useAlwaysOpenCard();
  const openingPin = useOpeningPin(cardId);
  const details = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const card = document.getElementById(cardId);
    if (!isOpen || !canClose || !card) return;
    const close = () =>
      setOpenCardId((current) => (current === cardId ? null : current));
    let pressed: { x: number; y: number } | null = null;
    const press = (event: PointerEvent) => {
      pressed = { x: event.clientX, y: event.clientY };
    };
    const clickAway = (event: MouseEvent) => {
      const target = event.target as Element;
      const wasDrag =
        event.detail > 0 &&
        pressed &&
        Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) >
          DRAG_PX;
      if (wasDrag || !target.isConnected || card.contains(target)) return;
      if (target.closest(KEEPS_CARD_OPEN)) return;
      close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (details.current?.contains(document.activeElement)) {
        card
          .querySelector<HTMLElement>('[data-card-toggle]')
          ?.focus({ preventScroll: true });
      }
      close();
    };
    document.addEventListener('pointerdown', press, true);
    const armAfterOpeningClick = setTimeout(() =>
      document.addEventListener('click', clickAway),
    );
    document.addEventListener('keydown', escape);
    return () => {
      clearTimeout(armAfterOpeningClick);
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('click', clickAway);
      document.removeEventListener('keydown', escape);
    };
  }, [isOpen, canClose, cardId, openingPin]);

  return { isOpen, details };
}
