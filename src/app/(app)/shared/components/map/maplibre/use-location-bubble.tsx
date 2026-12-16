import { MapPin } from 'lucide-react';
import { Popup } from 'maplibre-gl';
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
      remove();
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
        className: 'pin-card-popup',
      })
        .setLngLat(coordinates)
        .setDOMContent(element);
      const resized = new ResizeObserver(() => popup.setLngLat(coordinates));
      resized.observe(element);
      popup.on('close', () => {
        resized.disconnect();
        setBubble((current) => (current?.popup === popup ? null : current));
      });
      popup.addTo(map);
      shownRef.current = popup;
      setBubble({ coordinates, element, popup });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') remove();
    };

    map.on('click', offer);
    map.on('dblclick', remove);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      map.off('click', offer);
      map.off('dblclick', remove);
      document.removeEventListener('keydown', onKeyDown);
      remove();
    };
  }, [isMapLoaded, isOffered]);

  return (
    bubble &&
    createPortal(
      <Button
        type="button"
        data-testid="location-bubble"
        className="min-h-11 gap-1 shadow-md"
        onClick={() => {
          bubble.popup.remove();
          onAdd?.(bubble.coordinates);
        }}
      >
        <MapPin className="size-4" aria-hidden="true" />
        {t('search.add_location_here', {
          defaultValue: 'Add your location here',
        })}
      </Button>,
      bubble.element,
    )
  );
}
