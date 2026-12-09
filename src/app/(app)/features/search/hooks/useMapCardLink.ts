import { useAtom, useSetAtom } from 'jotai';
import type { CSSProperties, FocusEvent } from 'react';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import {
  hoveredCardIdAtom,
  LINK_GOLD,
  pickedCardIdAtom,
} from '@/app/(app)/shared/store/map-link';

const GOLD_OUTLINE: CSSProperties = {
  outline: `2px solid ${LINK_GOLD}`,
  outlineOffset: 2,
};

/**
 * Props that tie a result card to its map pin: hovering or focusing the card
 * shows the pin, and the card is outlined in gold while it is the picked one.
 * Only the v2 page links them.
 */
export function useMapCardLink(cardId: string) {
  const v2 = useAppConfig().featureFlags?.enableV2Api === true;
  const [pickedId, setPickedId] = useAtom(pickedCardIdAtom);
  const setHoveredId = useSetAtom(hoveredCardIdAtom);

  if (!v2) return {};

  const isPicked = pickedId === cardId;
  const leave = () =>
    setHoveredId((current) => (current === cardId ? null : current));

  return {
    'data-map-link': isPicked ? 'picked' : undefined,
    style: isPicked ? GOLD_OUTLINE : undefined,
    onMouseEnter: () => setHoveredId(cardId),
    onMouseLeave: leave,
    onFocus: () => setHoveredId(cardId),
    onBlur: (event: FocusEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget)) leave();
    },
    onClick: () => setPickedId(cardId),
  };
}
