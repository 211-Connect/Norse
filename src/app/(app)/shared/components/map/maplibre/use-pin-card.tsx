import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useSetAtom } from 'jotai';
import {
  type Map as MapLibreMap,
  type PaddingOptions,
  Popup,
} from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { scrollToResult } from '@/app/(app)/shared/lib/scroll-to-result';
import {
  closePinOpenedCardAtom,
  openCardFromPinAtom,
  pickedCardIdAtom,
  pinHoveredCardIdsAtom,
  pinPageRequestAtom,
} from '@/app/(app)/shared/store/map-link';
import { resultsViewAtom } from '@/app/(app)/shared/store/results';

import type { MarkerDef } from '../map-shared';
import { pagerCardIds, pagerLabel, stepPager } from './pin-pager';

const PIN_CARD_REACH_PX = 14;
const PIN_CARD_BRIDGE_PX = 8;

type PinCardOptions = {
  map: MapLibreMap | null;
  mapRef: RefObject<any>;
  renderPinCard?: (cardId: string, onLeave: () => void) => React.ReactNode;
  pinCardOnHover: boolean;
  isV2: boolean;
  showsList: boolean;
  popupPadding: () => PaddingOptions;
  onCardSized: (coordinates: [number, number], card: HTMLElement) => void;
  onLeave: () => void;
  onPersonMove: () => void;
};

export function usePinCard({
  map,
  mapRef,
  renderPinCard,
  pinCardOnHover,
  isV2,
  showsList,
  popupPadding,
  onCardSized,
  onLeave,
  onPersonMove,
}: PinCardOptions) {
  const { t } = useTranslation('common');
  const pinLabelRef = useRef<Popup | null>(null);
  const pinLabelInteractiveRef = useRef(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideFrameRef = useRef<number | null>(null);
  const pointerOnPinCardRef = useRef(false);
  const hasPinCardRef = useRef(Boolean(renderPinCard) && !pinCardOnHover);
  const hoverCardRef = useRef(Boolean(renderPinCard) && pinCardOnHover);
  const pinCardRef = useRef<Popup | null>(null);
  const openedPinIdRef = useRef<string | null>(null);
  const [pinCard, setPinCard] = useState<{
    cardIds: string[];
    index: number;
    element: HTMLDivElement;
    coordinates: [number, number];
  } | null>(null);
  const setPickedCardId = useSetAtom(pickedCardIdAtom);
  const openCardFromPin = useSetAtom(openCardFromPinAtom);
  const closePinOpenedCard = useSetAtom(closePinOpenedCardAtom);
  const setPinHoveredCardIds = useSetAtom(pinHoveredCardIdsAtom);
  const setPinPageRequest = useSetAtom(pinPageRequestAtom);
  const setResultsView = useSetAtom(resultsViewAtom);

  useEffect(() => {
    hasPinCardRef.current = Boolean(renderPinCard) && !pinCardOnHover;
    hoverCardRef.current = Boolean(renderPinCard) && pinCardOnHover;
    if (!renderPinCard) pinCardRef.current?.remove();
  }, [renderPinCard, pinCardOnHover]);

  useEffect(() => {
    if (!isV2 || !map) return;
    const closeForPerson = ({ originalEvent }: { originalEvent?: unknown }) => {
      if (!originalEvent) return;
      onPersonMove();
      hidePinLabel(true);
      pinCardRef.current?.remove();
      closePinOpenedCard();
    };
    map.on('movestart', closeForPerson);
    map.on('wheel', closeForPerson);
    return () => {
      map.off('movestart', closeForPerson);
      map.off('wheel', closeForPerson);
    };
  }, [map, isV2]);

  const openPinCard = (
    cardId: string,
    coordinates: [number, number],
    cardIds: string[] | null = null,
  ) => {
    const map = mapRef.current;
    if (!map) return;

    pinCardRef.current?.remove();
    const element = document.createElement('div');
    const popup = new Popup({
      closeButton: false,
      focusAfterOpen: false,
      offset: hoverCardRef.current
        ? PIN_CARD_REACH_PX - PIN_CARD_BRIDGE_PX
        : PIN_CARD_REACH_PX,
      maxWidth: 'none',
      className: hoverCardRef.current
        ? 'pin-card-popup pin-card-popup-hover'
        : 'pin-card-popup pin-card-popup-result',
      padding: popupPadding(),
    })
      .setLngLat(coordinates)
      .setDOMContent(element);
    // The card draws after the popup opens: place it again once it has a size.
    const resized = new ResizeObserver(() => {
      popup.setLngLat(coordinates);
      if (hoverCardRef.current) return;
      if (element.childElementCount > 0) {
        onCardSized(coordinates, popup.getElement());
      }
    });
    resized.observe(element);
    popup.on('close', () => {
      resized.disconnect();
      if (pinCardRef.current === popup) pointerOnPinCardRef.current = false;
      setPinCard((current) => (current?.element === element ? null : current));
    });
    popup.addTo(map);
    pinCardRef.current = popup;
    if (hoverCardRef.current) {
      popup
        .getElement()
        .style.setProperty('--pin-card-bridge', `${PIN_CARD_BRIDGE_PX}px`);
      popup.getElement().addEventListener('mouseenter', () => {
        pointerOnPinCardRef.current = true;
      });
      popup.getElement().addEventListener('mouseleave', () => {
        pointerOnPinCardRef.current = false;
        hidePinLabel();
      });
    }
    setPinCard({
      cardIds: cardIds ?? [cardId],
      index: Math.max(0, cardIds?.indexOf(cardId) ?? 0),
      element,
      coordinates,
    });
  };

  const stepPinCard = (delta: 1 | -1) =>
    setPinCard((current) =>
      current
        ? {
            ...current,
            index: stepPager(current.index, current.cardIds.length, delta),
          }
        : current,
    );

  const listsNames = (point: MarkerDef) => {
    const names = point.label?.trim().split('\n') ?? [];
    return names.length > 1 && point.labelCardIds?.length === names.length;
  };

  const goToResult = (
    id: string,
    pinPlace: [number, number] | undefined,
    showList = true,
  ) => {
    flushSync(() => openCardFromPin(id, pinPlace));
    if (showsList && showList) flushSync(() => setResultsView('list'));
    if (document.getElementById(id))
      scrollToResult(id, setPickedCardId, showsList ? Infinity : undefined);
    else setPinPageRequest(id);
  };

  useEffect(
    () => () => {
      if (hideFrameRef.current !== null)
        cancelAnimationFrame(hideFrameRef.current);
    },
    [],
  );

  const hidePinLabel = (immediate = false) => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = null;
    if (hideFrameRef.current !== null)
      cancelAnimationFrame(hideFrameRef.current);
    hideFrameRef.current = null;
    if (!immediate && hoverCardRef.current) {
      hideFrameRef.current = requestAnimationFrame(() => {
        hideFrameRef.current = null;
        if (!pointerOnPinCardRef.current) hidePinLabel(true);
      });
      return;
    }
    if (!immediate && pinLabelInteractiveRef.current) {
      hideTimerRef.current = setTimeout(() => hidePinLabel(true), 250);
      return;
    }
    if (hoverCardRef.current) {
      pointerOnPinCardRef.current = false;
      pinCardRef.current?.remove();
    }
    pinLabelRef.current?.remove();
    pinLabelRef.current = null;
    setPinHoveredCardIds((current) => (current.length ? [] : current));
  };

  const isPinCardShownAt = ([lng, lat]: [number, number]) => {
    const popup = pinCardRef.current;
    if (!popup?.isOpen()) return false;
    const shown = popup.getLngLat();
    return shown.lng === lng && shown.lat === lat;
  };

  const showPinLabel = (point: MarkerDef, coordinates: [number, number]) => {
    const map = mapRef.current;
    if (!map) return;

    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = null;
    if (hideFrameRef.current !== null)
      cancelAnimationFrame(hideFrameRef.current);
    hideFrameRef.current = null;
    setPinHoveredCardIds(point.memberIds ?? [point.cardId ?? point.id]);
    if (hoverCardRef.current) {
      if (isPinCardShownAt(coordinates)) return;
      pinLabelRef.current?.remove();
      const cardId = point.cardId ?? point.memberIds?.[0] ?? point.id;
      openPinCard(cardId, coordinates, pagerCardIds(point));
      return;
    }
    pinLabelRef.current?.remove();
    const text = point.label?.trim();
    if (!text) return;

    const names = text.split('\n');
    const interactive = listsNames(point);
    pinLabelInteractiveRef.current = interactive;
    const element = document.createElement('div');
    element.className =
      'bg-card text-card-foreground max-w-[14rem] overflow-hidden rounded-md border text-xs font-medium shadow-sm';
    names.forEach((name, index) => {
      const row = document.createElement(interactive ? 'button' : 'div');
      row.className = `block w-full truncate px-2 py-1 text-left${index > 0 ? ' border-t' : ''}${interactive ? ' hover:bg-accent focus-visible:bg-accent cursor-pointer underline-offset-2 hover:underline' : ''}`;
      row.textContent = name;
      if (interactive) {
        row.setAttribute('type', 'button');
        row.addEventListener('click', () => {
          hidePinLabel(true);
          const id = point.labelCardIds![index];
          if (hasPinCardRef.current) openPinCard(id, coordinates);
          else goToResult(id, point.coordinates);
        });
      }
      element.appendChild(row);
    });
    if (interactive) {
      element.addEventListener('mouseenter', () => {
        if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      });
      element.addEventListener('mouseleave', () => hidePinLabel());
    }
    pinLabelRef.current = new Popup({
      closeButton: false,
      closeOnClick: false,
      focusAfterOpen: false,
      offset: 14,
      maxWidth: 'none',
    })
      .setLngLat(coordinates)
      .setDOMContent(element)
      .addTo(map);
    pinLabelRef.current.getElement().style.pointerEvents = interactive
      ? 'auto'
      : 'none';
  };

  const openPin = (point: MarkerDef, coordinates?: [number, number]) => {
    const cardId = point.cardId ?? point.memberIds?.[0] ?? point.id;
    if (hasPinCardRef.current && coordinates) {
      const isSecondTap =
        pinCardRef.current?.isOpen() && openedPinIdRef.current === point.id;
      pinCardRef.current?.remove();
      openedPinIdRef.current = point.id;
      if (!isSecondTap) openPinCard(cardId, coordinates, pagerCardIds(point));
      return;
    }
    const showList = !listsNames(point);
    if (showList) hidePinLabel(true);
    else if (coordinates) showPinLabel(point, coordinates);
    goToResult(cardId, point.coordinates, showList);
  };

  const hoverPin = (point?: MarkerDef, coordinates?: [number, number]) => {
    if (hasPinCardRef.current) return;
    if (point && coordinates) showPinLabel(point, coordinates);
    else hidePinLabel();
  };

  return {
    openPin,
    hoverPin,
    opensOnTap: () => hasPinCardRef.current,
    isTapCardOpen: () =>
      hasPinCardRef.current && Boolean(pinCardRef.current?.isOpen()),
    tappedPlace: pinCardOnHover ? undefined : pinCard?.coordinates,
    popupRef: pinCardRef,
    card:
      pinCard && renderPinCard
        ? createPortal(
            <>
              {pinCard.cardIds.length > 1 && (
                <div
                  data-testid="pin-pager"
                  className="bg-card text-card-foreground mb-1 flex w-[min(14rem,55vw)] items-center justify-between rounded-md border px-1 text-xs font-medium shadow-md"
                >
                  <button
                    type="button"
                    data-testid="pin-pager-prev"
                    aria-label={t('map.previousService', {
                      defaultValue: 'Previous service at this address',
                    })}
                    className="flex size-11 items-center justify-center"
                    onClick={() => stepPinCard(-1)}
                  >
                    <ChevronLeft aria-hidden className="size-4" />
                  </button>
                  <span data-testid="pin-pager-label" className="text-center">
                    {pagerLabel(pinCard.index, pinCard.cardIds.length)}
                  </span>
                  <button
                    type="button"
                    data-testid="pin-pager-next"
                    aria-label={t('map.nextService', {
                      defaultValue: 'Next service at this address',
                    })}
                    className="flex size-11 items-center justify-center"
                    onClick={() => stepPinCard(1)}
                  >
                    <ChevronRight aria-hidden className="size-4" />
                  </button>
                </div>
              )}
              {renderPinCard(pinCard.cardIds[pinCard.index], onLeave)}
            </>,
            pinCard.element,
          )
        : null,
  };
}
