import { isV2Enabled } from '@/app/(app)/features/search/v2/enabled';
import { atom, useAtom, useAtomValue, useSetAtom } from 'jotai';
import { useMemo, useState } from 'react';
import type { CSSProperties, FocusEvent } from 'react';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import {
  hoveredCardIdAtom,
  pickedCardIdAtom,
  pickOutlineOffAtom,
  pinHoveredCardIdsAtom,
} from '@/app/(app)/shared/store/map-link';

const LINKED_OUTLINE: CSSProperties = {
  outline: '3px solid hsl(var(--primary))',
  outlineOffset: 1,
};

/**
 * Props that tie a result card to its map pin: hovering or focusing the card
 * shows the pin, and the card is outlined in the theme blue while it is the picked one,
 * until the pointer leaves it.
 * Only the v2 page links them.
 */
export function useMapCardLink(cardId: string) {
  const v2 = isV2Enabled(useAppConfig());
  const [pickedId, setPickedId] = useAtom(pickedCardIdAtom);
  const setHoveredId = useSetAtom(hoveredCardIdAtom);
  const [pickOutlineOff, setPickOutlineOff] = useAtom(pickOutlineOffAtom);
  const [isHovered, setIsHovered] = useState(false);
  const pinHoveredAtom = useMemo(
    () => atom((get) => get(pinHoveredCardIdsAtom).includes(cardId)),
    [cardId],
  );
  const isPinHovered = useAtomValue(pinHoveredAtom);

  if (!v2) return {};

  const isPicked = pickedId === cardId;
  const isLinked = (isPicked && !pickOutlineOff) || isHovered || isPinHovered;
  const enter = () => {
    setIsHovered(true);
    setHoveredId(cardId);
  };
  const leave = () => {
    setIsHovered(false);
    setHoveredId((current) => (current === cardId ? null : current));
  };

  return {
    'data-map-link': isPicked ? 'picked' : isLinked ? 'linked' : undefined,
    style: isLinked ? LINKED_OUTLINE : undefined,
    onMouseEnter: enter,
    onMouseLeave: () => {
      setPickOutlineOff(true);
      leave();
    },
    onFocus: enter,
    onBlur: (event: FocusEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget)) leave();
    },
    onClick: () => setPickedId(cardId),
  };
}
