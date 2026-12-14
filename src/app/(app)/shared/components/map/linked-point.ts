import type { MarkerDef } from './map-shared';

/** The point a result card stands for: its own pin, or the shared address it is at. */
export const findLinkedPoint = (points: MarkerDef[], cardId: string) =>
  points.find((point) => point.pinIds?.includes(cardId)) ??
  points.find((point) => (point.cardId ?? point.id) === cardId) ??
  points.find((point) => point.memberIds?.includes(cardId));
