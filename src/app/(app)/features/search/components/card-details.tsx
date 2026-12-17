'use client';

import { useEffect, useRef } from 'react';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import type { ResultType } from '@/app/(app)/shared/store/results';

import { detailsIdOf, useCardOpen } from '../hooks/useCardOpen';
import { SearchCardComponentId } from '../types/card-component-ids';
import {
  getSearchCardComponentById,
  shouldSearchCardComponentRender,
} from './card-component-registry';

const DETAIL_IDS = [
  SearchCardComponentId.DESCRIPTION,
  SearchCardComponentId.CATEGORIES,
  SearchCardComponentId.ELIGIBILITY,
  SearchCardComponentId.HOURS,
  SearchCardComponentId.APPLICATION_PROCESS,
];

const DRAG_PX = 5;
const KEEPS_CARD_OPEN =
  '[role="dialog"], [role="menu"], [role="tooltip"], .maplibregl-control-container, [data-testid="map-zoom-controls"]';

function useCloseOnClickAway(cardId: string) {
  const [isOpen, setOpenCardId] = useCardOpen(cardId);
  const details = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const card = document.getElementById(cardId);
    if (!isOpen || !card) return;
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
    document.addEventListener('click', clickAway);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('click', clickAway);
      document.removeEventListener('keydown', escape);
    };
  }, [isOpen, cardId]);

  return { isOpen, details };
}

export function CardDetails({
  result,
  shownIds,
}: {
  result: ResultType;
  shownIds: string[];
}) {
  const appConfig = useAppConfig();
  const { isOpen, details } = useCloseOnClickAway(result._id);

  if (!isOpen) return null;

  return (
    <div
      ref={details}
      id={detailsIdOf(result._id)}
      data-testid="card-details"
      className="flex flex-col gap-3 print:hidden"
    >
      {DETAIL_IDS.filter(
        (id) =>
          !shownIds.includes(id) &&
          shouldSearchCardComponentRender(id, result, appConfig),
      ).map((id) => {
        const Component = getSearchCardComponentById(id);
        return Component ? <Component key={id} result={result} /> : null;
      })}
    </div>
  );
}
