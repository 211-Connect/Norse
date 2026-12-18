import { Plus } from 'lucide-react';
import { Marker, Popup } from 'maplibre-gl';
import type { Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { Button } from '../../ui/button';
import { pointAt } from './points-layer';

type Bubble = {
  coordinates: [number, number];
  element: HTMLDivElement;
  popup: Popup;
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
  const isOffered = Boolean(onAdd);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isMapLoaded || !isOffered) return;

    const remove = () => shownRef.current?.remove();
    const offer = (event: MapMouseEvent) => {
      const wasOpen = shownRef.current?.isOpen() ?? false;
      remove();
      if (wasOpen) return;
      const isBareMap =
        event.originalEvent.target === map.getCanvas() &&
        !openCardRef.current?.isOpen() &&
        !pointAt(map, event.point);
      if (!isBareMap) return;

      const coordinates = event.lngLat.toArray() as [number, number];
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
      const resized = new ResizeObserver(() => popup.setLngLat(coordinates));
      resized.observe(element);
      const dot = document.createElement('div');
      dot.className =
        'bg-primary size-3.5 rounded-full border-2 border-white shadow';
      dot.dataset.testid = 'location-dot';
      const marker = new Marker({ element: dot })
        .setLngLat(coordinates)
        .addTo(map);
      popup.on('close', () => {
        marker.remove();
        resized.disconnect();
        setBubble((current) => (current?.popup === popup ? null : current));
      });
      popup.addTo(map);
      shownRef.current = popup;
      setBubble({ coordinates, element, popup });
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

  return (
    bubble &&
    createPortal(
      <Button
        type="button"
        variant="outline"
        data-testid="location-bubble"
        className="text-primary min-h-11 gap-1 rounded-full bg-white font-semibold shadow-md"
        onClick={() => {
          bubble.popup.remove();
          onAdd?.(bubble.coordinates);
        }}
      >
        <Plus className="size-4" aria-hidden="true" />
        {t('search.add_location_here', {
          defaultValue: 'Add your location here',
        })}
      </Button>,
      bubble.element,
    )
  );
}
