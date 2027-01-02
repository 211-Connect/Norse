import mapLibreGl, { AttributionControl } from 'maplibre-gl';
import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import { MAPLIBRE_STYLE_URL } from '@/app/(app)/shared/lib/constants';
import { createLogger } from '@/lib/logger';

import { bindPointEvents, describeShownPoints } from './points-layer';

const log = createLogger('maplibre');

const STYLE_RETRY_LIMIT = 3;
const STYLE_RETRY_MS = 1000;
const MAP_RETRY_LIMIT = 2;
const MAP_RETRY_MS = 2000;

/** What a reader does to the map, as opposed to a fit or a popup moving it. */
const INTERACTION_EVENTS = ['pointerdown', 'wheel', 'keydown'] as const;

type PointHandlers = Parameters<typeof bindPointEvents>;

type MapInstanceOptions = {
  containerRef: RefObject<HTMLDivElement | null>;
  mapRef: RefObject<any>;
  center?: [number, number];
  zoom?: number;
  autoRetry: boolean;
  onInteraction: () => void;
  onPinClick: PointHandlers[1];
  onPinHover: PointHandlers[2];
};

const patchAttributionToggleAccessibility = (container: HTMLElement | null) => {
  const attributionToggle = container?.querySelector<HTMLElement>(
    '.maplibregl-ctrl-attrib-button',
  );

  if (!attributionToggle) return;

  attributionToggle.removeAttribute('aria-label');

  if (attributionToggle.textContent?.trim()) return;

  const screenReaderLabel = document.createElement('span');
  screenReaderLabel.className = 'sr-only';
  screenReaderLabel.textContent = 'Toggle attribution';
  attributionToggle.append(screenReaderLabel);
};

/**
 * Owns the life of one map. Everything that hangs on a map is bound here or
 * keyed on the returned `map`, so a retry's new map gets it all again.
 */
export function useMapInstance(options: MapInstanceOptions) {
  const { containerRef, mapRef, center, zoom, autoRetry } = options;
  const handlers = useRef(options);
  handlers.current = options;

  const [map, setMap] = useState<mapLibreGl.Map | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [isMapLoaded, setIsMapLoaded] = useState(false);
  const [mapAttempt, setMapAttempt] = useState(0);
  const autoRetries = useRef(0);
  const retryMap = useCallback(() => {
    setMapError(null);
    setMapAttempt((attempt) => attempt + 1);
  }, []);

  useEffect(() => {
    if (!autoRetry || !mapError || autoRetries.current >= MAP_RETRY_LIMIT)
      return;
    const timer = window.setTimeout(
      () => {
        autoRetries.current += 1;
        retryMap();
      },
      MAP_RETRY_MS * (autoRetries.current + 1),
    );
    return () => window.clearTimeout(timer);
  }, [autoRetry, mapError, retryMap]);

  useEffect(() => {
    const container = containerRef.current;
    // Fits are counted per map: a new one starts again.
    delete container?.dataset.fitCount;
    let styleRetryTimer: ReturnType<typeof setTimeout> | undefined;
    let unbindPoints: (() => void) | undefined;
    try {
      const created = new mapLibreGl.Map({
        container: container || '',
        style: MAPLIBRE_STYLE_URL,
        zoom: zoom ?? 7,
        center: center ?? undefined,
        trackResize: true,
        attributionControl: false,
        // Keeps the result counts from hiding the basemap's labels, or the reverse.
        crossSourceCollisions: false,
      });
      mapRef.current = created;
      created.addControl(
        new AttributionControl({
          compact: true,
          customAttribution:
            '<a href="https://maplibre.org/" target="_blank">MapLibre</a>',
        }),
        'bottom-right',
      );
      requestAnimationFrame(() => {
        patchAttributionToggleAccessibility(container);
      });

      created.once('load', () => setIsMapLoaded(true));

      // For e2e tests, which can't see into the canvas: the zoom, the circles
      // in view and the counts shown, each time the map settles.
      created.on('idle', () => {
        const element = containerRef.current;
        if (!element || !created.style) return;

        const { places, counts } = describeShownPoints(created);
        element.dataset.zoom = created.getZoom().toFixed(2);
        element.dataset.shownPlaces = String(places);
        element.dataset.shownCounts = String(counts);
      });

      let styleRetries = 0;
      created.on('error', (e: any) => {
        log.error({ err: e.error ?? e }, 'MapLibre error');
        if (e.error?.url === MAPLIBRE_STYLE_URL) {
          if (styleRetries === STYLE_RETRY_LIMIT) {
            setMapError('Failed to load map');
            return;
          }
          styleRetries += 1;
          styleRetryTimer = setTimeout(
            () => created.setStyle(MAPLIBRE_STYLE_URL!, { diff: false }),
            STYLE_RETRY_MS * styleRetries,
          );
        }
        if (e.error?.message?.includes('WebGL')) {
          setMapError('WebGL is not supported on this device');
        }
      });

      unbindPoints = bindPointEvents(
        created,
        (...args) => handlers.current.onPinClick(...args),
        (...args) => handlers.current.onPinHover?.(...args),
      );
      setMap(created);
    } catch (error: any) {
      log.error({ err: error }, 'Failed to initialize MapLibre map');
      setMapError(
        error.message?.includes('WebGL')
          ? 'WebGL is not supported on this device'
          : 'Failed to load map',
      );
    }

    // Camera events don't say who moved the map (a wheel zoom carries no
    // original event), so any pointer, wheel or key on the map counts.
    const markInteraction = () => handlers.current.onInteraction();
    for (const type of INTERACTION_EVENTS) {
      container?.addEventListener(type, markInteraction, { passive: true });
    }

    return () => {
      for (const type of INTERACTION_EVENTS) {
        container?.removeEventListener(type, markInteraction);
      }
      clearTimeout(styleRetryTimer);
      unbindPoints?.();
      // Remove and clear ref so nothing acts on a torn-down map
      mapRef.current?.remove();
      mapRef.current = null;
      setMap(null);
      setIsMapLoaded(false);
    };
  }, [center, zoom, mapAttempt]);

  return { map, isMapLoaded, mapError, retryMap };
}
