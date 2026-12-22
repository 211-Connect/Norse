import { Plus, X } from 'lucide-react';
import { Marker, Popup } from 'maplibre-gl';
import type { Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { Button } from '../../ui/button';
import { pointAt } from './points-layer';

const AUTO_CLOSE_DELAY_MS = 5000;
const GLIDE_MS = 280;

const easeInOut = (t: number) =>
  t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;

type Bubble = {
  coordinates: [number, number];
  element: HTMLDivElement;
  popup: Popup;
  marker: Marker;
};

export function useLocationBubble(
  mapRef: RefObject<MapLibreMap | null>,
  isMapLoaded: boolean,
  openCardRef: RefObject<Popup | null>,
  onAdd?: (coordinates: [number, number]) => void,
) {
  const { t } = useTranslation('common');
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const shownRef = useRef<Popup | null>(null);
  const glideRef = useRef<{ frame: number; to: [number, number] } | null>(null);
  const isOffered = Boolean(onAdd);
  const bubbleRef = useRef<Bubble | null>(null);
  bubbleRef.current = bubble;

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isMapLoaded || !isOffered) return;

    const stopGlide = () => {
      if (glideRef.current) cancelAnimationFrame(glideRef.current.frame);
      glideRef.current = null;
    };
    const remove = () => {
      stopGlide();
      shownRef.current?.remove();
    };
    const glideTo = (current: Bubble, to: [number, number]) => {
      stopGlide();
      const from = map.project(current.popup.getLngLat());
      const end = map.project(to);
      const started = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, (now - started) / GLIDE_MS);
        const eased = easeInOut(progress);
        const place =
          progress === 1
            ? to
            : map
                .unproject([
                  from.x + (end.x - from.x) * eased,
                  from.y + (end.y - from.y) * eased,
                ])
                .toArray();
        current.popup.setLngLat(place as [number, number]);
        current.marker.setLngLat(place as [number, number]);
        glideRef.current =
          progress === 1 ? null : { frame: requestAnimationFrame(step), to };
      };
      glideRef.current = { frame: requestAnimationFrame(step), to };
      setBubble({ ...current, coordinates: to });
    };
    const offer = (event: MapMouseEvent) => {
      const isBareMap =
        event.originalEvent.target === map.getCanvas() &&
        !openCardRef.current?.isOpen() &&
        !pointAt(map, event.point);
      const coordinates = event.lngLat.toArray() as [number, number];
      const current = bubbleRef.current;
      if (isBareMap && current && shownRef.current === current.popup) {
        glideTo(current, coordinates);
        return;
      }
      remove();
      if (!isBareMap) return;

      const element = document.createElement('div');
      const popup = new Popup({
        closeButton: false,
        closeOnClick: false,
        focusAfterOpen: false,
        maxWidth: 'none',
        anchor: 'bottom',
        offset: 12,
        className: 'pin-card-popup',
      })
        .setLngLat(coordinates)
        .setDOMContent(element);
      const resized = new ResizeObserver(() =>
        popup.setLngLat(popup.getLngLat()),
      );
      resized.observe(element);
      const dot = document.createElement('div');
      dot.className =
        'bg-primary size-3.5 rounded-full border-2 border-white shadow';
      dot.dataset.testid = 'location-dot';
      const marker = new Marker({ element: dot })
        .setLngLat(coordinates)
        .addTo(map);
      popup.on('close', () => {
        stopGlide();
        if (shownRef.current === popup) shownRef.current = null;
        marker.remove();
        resized.disconnect();
        setBubble((current) => (current?.popup === popup ? null : current));
      });
      popup.addTo(map);
      shownRef.current = popup;
      setBubble({ coordinates, element, popup, marker });
    };
    const onPointerDownOutside = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target || map.getContainer().contains(target)) return;
      if (shownRef.current?.getElement()?.contains(target)) return;
      remove();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') remove();
    };

    map.on('click', offer);
    map.on('dblclick', remove);
    map.on('movestart', remove);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDownOutside);
    return () => {
      map.off('click', offer);
      map.off('dblclick', remove);
      map.off('movestart', remove);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDownOutside);
      remove();
    };
  }, [isMapLoaded, isOffered]);

  useEffect(() => {
    if (!bubble) return;
    const { element, popup } = bubble;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = () => {
      clearTimeout(timer);
      timer = setTimeout(() => popup.remove(), AUTO_CLOSE_DELAY_MS);
    };
    const pause = () => clearTimeout(timer);
    const resumeUnlessFocused = () => {
      if (!element.matches(':focus-within')) start();
    };
    element.addEventListener('pointerenter', pause);
    element.addEventListener('focusin', pause);
    element.addEventListener('pointerleave', resumeUnlessFocused);
    element.addEventListener('focusout', resumeUnlessFocused);
    start();
    return () => {
      pause();
      element.removeEventListener('pointerenter', pause);
      element.removeEventListener('focusin', pause);
      element.removeEventListener('pointerleave', resumeUnlessFocused);
      element.removeEventListener('focusout', resumeUnlessFocused);
    };
  }, [bubble]);

  return (
    bubble &&
    createPortal(
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          data-testid="location-bubble"
          className="text-primary min-h-11 gap-1 rounded-full bg-white font-semibold shadow-md hover:bg-slate-50"
          onClick={() => {
            bubble.popup.remove();
            onAdd?.(bubble.coordinates);
          }}
        >
          <Plus className="size-4" aria-hidden="true" />
          {t('search.add_location_here', {
            defaultValue: 'Add your location here',
          })}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          data-testid="location-bubble-close"
          aria-label={t('search.close_location_bubble', {
            defaultValue: 'Close',
          })}
          className="size-11 shrink-0 rounded-full bg-white shadow-md hover:bg-slate-50"
          onClick={() => bubble.popup.remove()}
        >
          <X className="size-4" aria-hidden="true" />
        </Button>
      </div>,
      bubble.element,
    )
  );
}
