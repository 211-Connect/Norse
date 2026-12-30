import { type Map as MapLibreMap, Marker } from 'maplibre-gl';
import { useEffect, useRef } from 'react';

import { isValidCoordinate } from '@/utils/isValidCoordinate';

import type { MarkerDef } from '../map-shared';

type MarkerHandlers = {
  onEnter: (marker: MarkerDef) => void;
  onLeave: () => void;
  onClick: (marker: MarkerDef, event: Event) => void;
};

/** A result on a map without canvas circles: a resource page, favorites. */
const createResultDot = () => {
  const element = document.createElement('div');
  element.className = 'result-dot';
  element.dataset.testid = 'map-result-dot';

  return element;
};

/**
 * Lets a keyboard reach a circle drawn on the canvas. It shows only as a focus
 * ring, and the mouse goes through it to the canvas.
 */
const createPointFocusTarget = () => {
  const element = document.createElement('div');
  element.className = 'point-focus-target';

  return element;
};

/** One DOM marker for each result of the list's page. */
export function useResultMarkers(
  map: MapLibreMap | null,
  markers: MarkerDef[],
  hasPoints: boolean,
  handlers: MarkerHandlers,
) {
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    if (!map) return;

    const added = markers.map((m) => {
      const marker = new Marker({
        element: hasPoints ? createPointFocusTarget() : createResultDot(),
      });
      if (!isValidCoordinate(m.coordinates)) return marker;

      const element = marker.getElement();
      marker.setLngLat(m.coordinates!);
      element.style.cursor = 'pointer';
      element.setAttribute('tabindex', '0');
      element.setAttribute('role', 'button');
      element.setAttribute(
        'aria-label',
        `Map marker for ${m.label?.trim() || 'resource'}`,
      );
      element.removeAttribute('aria-disabled');
      element.classList.add('custom-marker');
      if (hasPoints) {
        element.dataset.testid = 'map-point';
        element.dataset.resources = String(m.count ?? 1);
      }
      element.addEventListener('mouseenter', () => latest.current.onEnter(m));
      element.addEventListener('mouseleave', () => latest.current.onLeave());
      element.addEventListener('click', (event) =>
        latest.current.onClick(m, event),
      );
      element.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          element.click();
        }
      });
      marker.addTo(map);

      return marker;
    });

    return () => added.forEach((marker) => marker.remove());
  }, [map, markers, hasPoints]);
}
