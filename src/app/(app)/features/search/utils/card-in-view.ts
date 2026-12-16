type Span = { top: number; bottom: number };

const STILL_READING_SHARE = 0.25;

export function visibleShare(card: Span, view: Span): number {
  const room = Math.min(card.bottom - card.top, view.bottom - view.top);
  if (room <= 0) return 0;
  const seen =
    Math.min(card.bottom, view.bottom) - Math.max(card.top, view.top);
  return Math.max(0, seen) / room;
}

export const scrolledAway = (card: Span, view: Span): boolean =>
  visibleShare(card, view) < STILL_READING_SHARE;
