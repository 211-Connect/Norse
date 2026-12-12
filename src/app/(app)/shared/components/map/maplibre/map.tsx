'use client';

import { Minus, Plus } from 'lucide-react';
import mapLibreGl, {
  AttributionControl,
  LngLatBounds,
  LngLatLike,
  Marker,
  Popup,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Protocol } from 'pmtiles';
import { useAtomValue, useSetAtom } from 'jotai';
import { useEffect, useRef, useState } from 'react';

import { isInsidePadding, measureControlPadding } from './control-padding';
import { useTranslation } from 'react-i18next';

import { MAPLIBRE_STYLE_URL } from '@/app/(app)/shared/lib/constants';
import { scrollToResult } from '@/app/(app)/shared/lib/scroll-to-result';
import { cn } from '@/app/(app)/shared/lib/utils';
import {
  hoveredCardIdAtom,
  pickedCardIdAtom,
  pinHoveredCardIdsAtom,
  pinPageRequestAtom,
} from '@/app/(app)/shared/store/map-link';
import { createLogger } from '@/lib/logger';
import { isValidCoordinate } from '@/utils/isValidCoordinate';

import { MapErrorFallback } from '../map-error-fallback';
import {
  MarkerDef,
  SEARCH_AREA_COLOR,
  SEARCH_AREA_FILL_OPACITY,
  SEARCH_REACH_COLOR,
  SEARCH_REACH_DASH,
  SEARCH_REACH_FILL_OPACITY,
  ServiceAreaGeoJSON,
  getBoundsFromServiceArea,
  getCentralExtent,
  getCoreExtent,
  toPlaceKey,
  toPlacesSignature,
  normalizeServiceArea,
} from '../map-shared';
import {
  bindPointEvents,
  describeShownPoints,
  getLowestPointsLayerId,
  removePointsLayer,
  setPointsData,
  setLinkedPlace,
} from './points-layer';

const log = createLogger('maplibre');

/** The user's pin next to result circles: smaller, so it doesn't hide them. */
const COMPACT_MARKER_SCALE = 0.72;

/** What a reader does to the map, as opposed to a fit or a popup moving it. */
/** Waits out the gap between two cards so the map does not bounce back and forth. */
const HOVER_RESTORE_DELAY_MS = 150;
const HOVER_EASE_MS = 700;

const INTERACTION_EVENTS = ['pointerdown', 'wheel', 'keydown'] as const;

/**
 * Lets a keyboard reach a circle drawn on the canvas. It shows only as a focus
 * ring, and the mouse goes through it to the canvas.
 */
const createPointFocusTarget = () => {
  const element = document.createElement('div');
  element.className = 'point-focus-target';

  return element;
};

const ZOOM_BUTTON =
  'hover:bg-accent focus-visible:ring-ring flex size-8 items-center justify-center transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset';

/** The point a result card stands for: its own pin, or the shared address it is at. */
const findLinkedPoint = (points: MarkerDef[], cardId: string) =>
  points.find((point) => (point.cardId ?? point.id) === cardId) ??
  points.find((point) => point.memberIds?.includes(cardId));

const getCoreBounds = (coordinates: [number, number][], central: boolean) => {
  const extent = central
    ? getCentralExtent(coordinates)
    : getCoreExtent(coordinates);

  return extent ? new LngLatBounds(extent[0], extent[1]) : new LngLatBounds();
};

type MapProps = {
  center?: [number, number];
  zoom?: number;
  markers: MarkerDef[];
  usersLocation: any[];
  disableUserLocation?: boolean;
  serviceArea?: ServiceAreaGeoJSON;
  points?: MarkerDef[];
  /** Outline of the area the search is filtered to: drawn under the results, and the view fits it. */
  searchArea?: ServiceAreaGeoJSON;
  /** The area grown by the search radius: drawn lighter under the area, and the view fits it instead. */
  searchReach?: ServiceAreaGeoJSON;
  /** Frame the view on the results nearest their centre, leaving far outliers out. */
  fitCentral?: boolean;
};

const SEARCH_AREA_SOURCE_ID = 'search-area';
const SEARCH_AREA_FILL_ID = 'search-area-fill';
const SEARCH_AREA_OUTLINE_ID = 'search-area-outline';
const SEARCH_REACH_SOURCE_ID = 'search-reach';
const SEARCH_REACH_FILL_ID = 'search-reach-fill';
const SEARCH_REACH_OUTLINE_ID = 'search-reach-outline';

// Allows maplibre to load pmtiles from a single hosted file
// https://docs.protomaps.com/pmtiles/maplibre
const protocol = new Protocol();
mapLibreGl.addProtocol('pmtiles', protocol.tile);

export function Map({
  center,
  zoom,
  markers,
  usersLocation,
  disableUserLocation,
  serviceArea,
  points,
  searchArea,
  searchReach,
  fitCentral = false,
}: MapProps) {
  const { t } = useTranslation('common');
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapLibreMap = useRef<any>(null);
  const _markers = useRef<maplibregl.Marker[]>([]);
  const pinLabelRef = useRef<maplibregl.Popup | null>(null);
  const pinLabelInteractiveRef = useRef(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setPickedCardId = useSetAtom(pickedCardIdAtom);
  const setPinHoveredCardIds = useSetAtom(pinHoveredCardIdsAtom);
  const setPinPageRequest = useSetAtom(pinPageRequestAtom);
  const hoveredCardId = useAtomValue(hoveredCardIdAtom);
  // A circle is known by its place: the uploaded locations outlive a page change.
  const pointsByPlaceRef = useRef(new globalThis.Map<string, MarkerDef>());
  const lastFitKeyRef = useRef<string | null>(null);
  // The rest of a search's points load after its page's; a reader who has used
  // the map by then keeps their view.
  const lastMarkersKeyRef = useRef<string | null>(null);
  const userInteractedRef = useRef(false);
  const movedDuringHoverRef = useRef(false);
  const restoringOriginRef = useRef<unknown>(null);
  const hoverRestoreRef = useRef<{
    center: maplibregl.LngLat;
    zoom: number;
    bounds: maplibregl.LngLatBounds;
    visible: maplibregl.LngLatBounds;
  } | null>(null);
  // With an area, the area frames the view, not the results.
  const hasSearchAreaRef = useRef(Boolean(searchArea));

  const [mapError, setMapError] = useState<string | null>(null);
  const [isMapLoaded, setIsMapLoaded] = useState(false);

  // Declared before the markers' effect, which reads it in the same commit.
  useEffect(() => {
    hasSearchAreaRef.current = Boolean(searchArea);
  }, [searchArea]);

  const patchAttributionToggleAccessibility = () => {
    const attributionToggle = mapContainer.current?.querySelector<HTMLElement>(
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

  const applyMarkerSemantics = (
    markerElement: HTMLElement,
    interactive: boolean,
  ) => {
    if (!interactive) {
      markerElement.removeAttribute('aria-label');
      markerElement.removeAttribute('role');
      markerElement.removeAttribute('tabindex');
      markerElement.setAttribute('aria-hidden', 'true');
      return;
    }

    markerElement.removeAttribute('aria-hidden');
  };

  useEffect(() => {
    try {
      mapLibreMap.current = new mapLibreGl.Map({
        container: mapContainer.current || '',
        style: MAPLIBRE_STYLE_URL,
        zoom: zoom ?? 7,
        center: center ?? undefined,
        trackResize: true,
        attributionControl: false,
        // Keeps the result counts from hiding the basemap's labels, or the reverse.
        crossSourceCollisions: false,
      });
      mapLibreMap.current.addControl(
        new AttributionControl({
          compact: true,
          customAttribution:
            '<a href="https://maplibre.org/" target="_blank">MapLibre</a>',
        }),
        'bottom-right',
      );
      requestAnimationFrame(() => {
        patchAttributionToggleAccessibility();
      });

      mapLibreMap.current.once('load', () => setIsMapLoaded(true));

      // For e2e tests, which can't see into the canvas: the zoom, the circles
      // in view and the counts shown, each time the map settles.
      const map = mapLibreMap.current;
      map.on('idle', () => {
        const element = mapContainer.current;
        if (!element || !map.style) return;

        const { places, counts } = describeShownPoints(map);
        element.dataset.zoom = map.getZoom().toFixed(2);
        element.dataset.shownPlaces = String(places);
        element.dataset.shownCounts = String(counts);
      });

      mapLibreMap.current.on('error', (e: any) => {
        log.error({ err: e.error ?? e }, 'MapLibre error');
        if (e.error?.message?.includes('WebGL')) {
          setMapError('WebGL is not supported on this device');
        }
      });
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
    const container = mapContainer.current;
    const markInteraction = () => {
      userInteractedRef.current = true;
      movedDuringHoverRef.current = true;
    };
    for (const type of INTERACTION_EVENTS) {
      container?.addEventListener(type, markInteraction, { passive: true });
    }

    return () => {
      for (const type of INTERACTION_EVENTS) {
        container?.removeEventListener(type, markInteraction);
      }
      // Remove and clear ref so other effects don't act on a torn-down map
      mapLibreMap.current?.remove();
      mapLibreMap.current = null;
      lastFitKeyRef.current = null;
      lastMarkersKeyRef.current = null;
      userInteractedRef.current = false;
      setIsMapLoaded(false);
    };
  }, [center, zoom]);

  const goToResult = (id: string) => {
    if (document.getElementById(id)) scrollToResult(id, setPickedCardId);
    else setPinPageRequest(id);
  };

  const hidePinLabel = (immediate = false) => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = null;
    if (!immediate && pinLabelInteractiveRef.current) {
      hideTimerRef.current = setTimeout(() => hidePinLabel(true), 250);
      return;
    }
    pinLabelRef.current?.remove();
    pinLabelRef.current = null;
    setPinHoveredCardIds((current) => (current.length ? [] : current));
  };

  const showPinLabel = (point: MarkerDef, coordinates: [number, number]) => {
    const map = mapLibreMap.current;
    if (!map) return;

    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = null;
    pinLabelRef.current?.remove();
    setPinHoveredCardIds(point.memberIds ?? [point.cardId ?? point.id]);
    const text = point.label?.trim();
    if (!text) return;

    const names = text.split('\n');
    const interactive =
      names.length > 1 && point.labelCardIds?.length === names.length;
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
          goToResult(point.labelCardIds![index]);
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

  useEffect(() => {
    if (!mapLibreMap.current) return;
    const bounds = new LngLatBounds();

    _markers.current?.forEach((m) => m.remove());

    _markers.current = markers.map((m) => {
      const marker = new Marker(
        points ? { element: createPointFocusTarget() } : undefined,
      );
      const markerElement = marker.getElement();
      const markerLabel = m.label?.trim() || 'resource';

      const hasValidCoordinates = isValidCoordinate(m.coordinates);

      if (hasValidCoordinates) {
        marker.setLngLat(m.coordinates!);
        markerElement.style.cursor = 'pointer';
        markerElement.setAttribute('tabindex', '0');
        markerElement.setAttribute('role', 'button');
        markerElement.setAttribute(
          'aria-label',
          `Map marker for ${markerLabel}`,
        );
        markerElement.removeAttribute('aria-disabled');
        markerElement.classList.add('custom-marker');
        if (points) {
          markerElement.dataset.testid = 'map-point';
          markerElement.dataset.resources = String(m.count ?? 1);
        }
        markerElement.addEventListener('mouseenter', () => {
          if (m.coordinates) showPinLabel(m, m.coordinates);
        });
        markerElement.addEventListener('mouseleave', () => hidePinLabel());
        markerElement.addEventListener('click', () => {
          goToResult(m.cardId ?? m.memberIds?.[0] ?? m.id);
        });
        markerElement.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            markerElement.click();
          }
        });

        marker.addTo(mapLibreMap.current);
        bounds.extend(m.coordinates!); // Only extend if coordinates are valid
      }

      return marker;
    });

    let userMarker: maplibregl.Marker | null = null;

    // Add users location as a map pin
    if (
      usersLocation?.length > 0 &&
      !isNaN(usersLocation[0]) &&
      !isNaN(usersLocation[1])
    ) {
      const marker = new Marker(
        points ? { scale: COMPACT_MARKER_SCALE } : undefined,
      );

      marker.setLngLat(usersLocation as LngLatLike);

      const markerElement = marker.getElement();
      markerElement.classList.add('users-location-marker');
      applyMarkerSemantics(markerElement, false);
      marker.addTo(mapLibreMap.current);

      userMarker = marker;
      _markers.current.push(marker);

      if (!disableUserLocation) {
        bounds.extend(usersLocation as LngLatLike);
      }
    }

    // Points hold every result, so turning the list's page only swaps which of
    // them are dark: the same places, which must not move the map under the
    // reader. Compared by place, as a shared address's id changes with the page,
    // and by signature, as sorting 10,000 places on every change is too slow.
    const fitKey = points
      ? `${toPlacesSignature(points)}|${usersLocation?.join() ?? ''}`
      : null;
    const isSameSet = fitKey !== null && fitKey === lastFitKeyRef.current;
    lastFitKeyRef.current = fitKey;

    // The same page with more points is a search's pins arriving, not a new view.
    const markersKey = markers.map((marker) => marker.id).join();
    const keepsUserView =
      Boolean(points) &&
      markersKey === lastMarkersKeyRef.current &&
      userInteractedRef.current;
    lastMarkersKeyRef.current = markersKey;

    if (isSameSet || keepsUserView || hasSearchAreaRef.current) return;

    const fittedCount = _markers.current.length + (points?.length ?? 0);

    // A few distant results shouldn't zoom every search out to the continent.
    // The list's markers are among the points, so the points alone frame them.
    const framed = points ?? (fitCentral ? markers : null);
    const fitTarget = framed
      ? getCoreBounds(
          framed.flatMap((point) =>
            isValidCoordinate(point.coordinates) ? [point.coordinates] : [],
          ),
          fitCentral,
        )
      : bounds;

    if (framed && userMarker && !disableUserLocation) {
      fitTarget.extend(usersLocation as LngLatLike);
    }

    if (!fitTarget.isEmpty()) {
      userInteractedRef.current = false;
      if (fittedCount > 0 && fittedCount <= 2) {
        mapLibreMap.current.fitBounds(fitTarget, {
          padding: measureControlPadding(mapContainer.current),
          animate: false,
          maxZoom: 15, // Zoom level for single or two markers
        });
      } else if (fittedCount > 0) {
        mapLibreMap.current.fitBounds(fitTarget, {
          padding: measureControlPadding(mapContainer.current),
          animate: false,
          maxZoom: 13, // Add maximum zoom constraint for multiple locations
        });
      } else {
        mapLibreMap.current.fitBounds(fitTarget, {
          zoom: zoom,
          animate: false,
          maxZoom: 12, // Add maximum zoom constraint for fallback
        });
      }
    }
  }, [markers, points, usersLocation, disableUserLocation, zoom, fitCentral]);

  useEffect(() => {
    pointsByPlaceRef.current = new globalThis.Map(
      (points ?? []).flatMap((point) =>
        isValidCoordinate(point.coordinates)
          ? [[toPlaceKey(point.coordinates!), point] as const]
          : [],
      ),
    );
  }, [points]);

  useEffect(() => {
    const map: maplibregl.Map | null = mapLibreMap.current;
    if (!map || !isMapLoaded) return;

    if (points) setPointsData(map, points);
    else removePointsLayer(map);
  }, [points, isMapLoaded]);

  useEffect(() => {
    const map: maplibregl.Map | null = mapLibreMap.current;
    if (!map || !isMapLoaded || !points) return;

    const point = hoveredCardId
      ? findLinkedPoint(points, hoveredCardId)
      : undefined;
    const placeKey =
      point && isValidCoordinate(point.coordinates)
        ? toPlaceKey(point.coordinates!)
        : null;

    setLinkedPlace(map, placeKey);
    if (placeKey) {
      mapContainer.current?.setAttribute('data-linked-place', placeKey);
    }

    if (hoveredCardId) restoringOriginRef.current = null;

    if (point && isValidCoordinate(point.coordinates)) {
      const [targetLng, targetLat] = point.coordinates as [number, number];
      const target: [number, number] = [targetLng, targetLat];
      const padding = measureControlPadding(mapContainer.current);
      const { clientWidth: width, clientHeight: height } = map.getContainer();
      if (
        !hoverRestoreRef.current &&
        !isInsidePadding(map.project(target), { width, height }, padding)
      ) {
        movedDuringHoverRef.current = false;
        hoverRestoreRef.current = {
          center: map.getCenter(),
          zoom: map.getZoom(),
          bounds: map.getBounds(),
          visible: new LngLatBounds(
            map.unproject([padding.left ?? 0, height - (padding.bottom ?? 0)]),
            map.unproject([width - (padding.right ?? 0), padding.top ?? 0]),
          ),
        };
      }
      const origin = hoverRestoreRef.current;
      if (origin) {
        if (origin.visible.contains(target)) {
          map.easeTo({
            center: origin.center,
            zoom: origin.zoom,
            duration: HOVER_EASE_MS,
          });
        } else {
          const reach = new LngLatBounds(
            origin.visible.getSouthWest(),
            origin.visible.getNorthEast(),
          ).extend(target);
          const wider = map.cameraForBounds(reach, {
            padding,
            maxZoom: origin.zoom,
          });
          if (wider?.zoom !== undefined && wider.center) {
            map.easeTo({
              center: wider.center,
              zoom: wider.zoom,
              duration: HOVER_EASE_MS,
            });
          }
        }
      }
    }

    const container = mapContainer.current;
    const publishPixel = () => {
      if (!point || !isValidCoordinate(point.coordinates)) return;
      const { x, y } = map.project(point.coordinates as [number, number]);
      container?.setAttribute(
        'data-linked-pixel',
        `${Math.round(x)},${Math.round(y)}`,
      );
    };
    publishPixel();
    map.on('moveend', publishPixel);

    return () => {
      map.off('moveend', publishPixel);
      container?.removeAttribute('data-linked-pixel');
      mapContainer.current?.removeAttribute('data-linked-place');
      setLinkedPlace(map, null);
    };
  }, [hoveredCardId, points, isMapLoaded]);

  useEffect(() => {
    const map: maplibregl.Map | null = mapLibreMap.current;
    if (!map || !isMapLoaded) return;
    const hoveredPoint = hoveredCardId
      ? findLinkedPoint(points ?? [], hoveredCardId)
      : undefined;
    if (hoveredPoint && isValidCoordinate(hoveredPoint.coordinates)) return;

    const timer = window.setTimeout(() => {
      const origin = hoverRestoreRef.current;
      if (!origin) return;

      if (movedDuringHoverRef.current) {
        hoverRestoreRef.current = null;
        return;
      }
      restoringOriginRef.current = origin;
      const finish = (event: { restoring?: unknown }) => {
        if (event.restoring !== origin) return;
        map.off('moveend', finish);
        if (restoringOriginRef.current !== origin) return;
        restoringOriginRef.current = null;
        hoverRestoreRef.current = null;
      };
      map.on('moveend', finish);
      map.easeTo(
        { center: origin.center, zoom: origin.zoom, duration: HOVER_EASE_MS },
        { restoring: origin },
      );
    }, HOVER_RESTORE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [hoveredCardId, points, isMapLoaded]);

  useEffect(() => {
    const map: maplibregl.Map | null = mapLibreMap.current;
    const container = mapContainer.current;
    if (!map || !container || !isMapLoaded) return;

    const publish = () => {
      const { lng, lat } = map.getCenter();
      container.setAttribute('data-map-center', `${lng},${lat}`);
      container.setAttribute('data-map-zoom', String(map.getZoom()));
    };
    publish();
    map.on('moveend', publish);
    return () => {
      map.off('moveend', publish);
    };
  }, [isMapLoaded]);

  useEffect(() => {
    const map: maplibregl.Map | null = mapLibreMap.current;
    if (!map) return;

    return bindPointEvents(
      map,
      (placeKey) => {
        const point = pointsByPlaceRef.current.get(placeKey);
        if (!point) return;

        hidePinLabel(true);
        goToResult(point.cardId ?? point.memberIds?.[0] ?? point.id);
      },
      (placeKey, coordinates) => {
        const point = placeKey
          ? pointsByPlaceRef.current.get(placeKey)
          : undefined;
        if (point && coordinates) showPinLabel(point, coordinates);
        else hidePinLabel();
      },
    );
  }, [center, zoom]);

  useEffect(() => {
    const map: maplibregl.Map | null = mapLibreMap.current;
    if (!map || !isMapLoaded) return;

    const cleanup = () => {
      mapContainer.current?.removeAttribute('data-search-area');
      mapContainer.current?.removeAttribute('data-search-reach');
      try {
        for (const layer of [
          SEARCH_AREA_FILL_ID,
          SEARCH_AREA_OUTLINE_ID,
          SEARCH_REACH_FILL_ID,
          SEARCH_REACH_OUTLINE_ID,
        ]) {
          if (map.getLayer(layer)) map.removeLayer(layer);
        }
        for (const source of [SEARCH_AREA_SOURCE_ID, SEARCH_REACH_SOURCE_ID]) {
          if (map.getSource(source)) map.removeSource(source);
        }
      } catch {
        // The map may already be gone.
      }
    };

    cleanup();
    if (!searchArea) return;

    const normalized = normalizeServiceArea(structuredClone(searchArea));
    if (!normalized) return;
    const reach = searchReach
      ? normalizeServiceArea(structuredClone(searchReach))
      : null;

    try {
      // Under the result circles, so the area never hides a result.
      const beforeId = getLowestPointsLayerId(map);
      // The radius first, so the area's own outline sits on top of it.
      if (reach) {
        map.addSource(SEARCH_REACH_SOURCE_ID, {
          type: 'geojson',
          data: { type: 'Feature', geometry: reach as any, properties: {} },
        });
        map.addLayer(
          {
            id: SEARCH_REACH_FILL_ID,
            type: 'fill',
            source: SEARCH_REACH_SOURCE_ID,
            paint: {
              'fill-color': SEARCH_REACH_COLOR,
              'fill-opacity': SEARCH_REACH_FILL_OPACITY,
            },
          },
          beforeId,
        );
        map.addLayer(
          {
            id: SEARCH_REACH_OUTLINE_ID,
            type: 'line',
            source: SEARCH_REACH_SOURCE_ID,
            paint: {
              'line-color': SEARCH_REACH_COLOR,
              'line-width': 2,
              'line-dasharray': SEARCH_REACH_DASH,
            },
          },
          beforeId,
        );
      }
      map.addSource(SEARCH_AREA_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'Feature', geometry: normalized as any, properties: {} },
      });
      map.addLayer(
        {
          id: SEARCH_AREA_FILL_ID,
          type: 'fill',
          source: SEARCH_AREA_SOURCE_ID,
          paint: {
            'fill-color': SEARCH_AREA_COLOR,
            'fill-opacity': SEARCH_AREA_FILL_OPACITY,
          },
        },
        beforeId,
      );
      map.addLayer(
        {
          id: SEARCH_AREA_OUTLINE_ID,
          type: 'line',
          source: SEARCH_AREA_SOURCE_ID,
          paint: {
            'line-color': SEARCH_AREA_COLOR,
            'line-width': 2,
            'line-opacity': 0.8,
          },
        },
        beforeId,
      );

      const bounds = getBoundsFromServiceArea(reach ?? normalized);
      if (bounds) {
        userInteractedRef.current = false;
        map.fitBounds(bounds, { padding: 40, animate: false });
      }
      // The canvas has no DOM: tests read that the outlines are drawn here.
      mapContainer.current?.setAttribute('data-search-area', 'shown');
      if (reach) {
        mapContainer.current?.setAttribute('data-search-reach', 'shown');
      }
    } catch (err) {
      log.warn({ err }, 'Failed to draw the search area');
    }

    return cleanup;
  }, [searchArea, searchReach, isMapLoaded]);

  // The map component displays a service area polygon when there are no valid markers.
  // normalizeServiceArea: Ensures all polygon rings are closed and supports Polygon, MultiPolygon, and GeometryCollection types. It modifies the geometry so it is valid for rendering.
  // getBoundsFromServiceArea: Calculates the bounding box for the geometry (including inside a GeometryCollection) by scanning all coordinates.
  // When rendering, the normalized geometry is added as a GeoJSON source/layer. The map then uses the bounds from getBoundsFromServiceArea to fit the view to the service area, with padding.
  // This ensures the service area is always visible and correctly framed on the map.
  useEffect(() => {
    if (!mapLibreMap.current) return;

    const map = mapLibreMap.current as any;
    const hasMarkers =
      Array.isArray(markers) &&
      markers.some((m) => isValidCoordinate(m.coordinates));
    let cancelled = false;

    // Cleanup helper with guards (map may be removed before style load)
    const cleanup = () => {
      try {
        if (map.getLayer('service-area-fill'))
          map.removeLayer('service-area-fill');
        if (map.getLayer('service-area-outline'))
          map.removeLayer('service-area-outline');
        if (map.getSource('service-area')) map.removeSource('service-area');
      } catch {}
    };

    if (hasMarkers || !serviceArea) {
      cleanup();
      return; // Nothing to do if we have markers or no polygon
    }

    const normalized = normalizeServiceArea(
      JSON.parse(JSON.stringify(serviceArea)),
    );
    if (!normalized) return;

    const sourceData = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: normalized,
          properties: {},
        },
      ],
    } as any;

    const addLayer = () => {
      if (cancelled) return;
      if (!map || !map.style) return;

      cleanup(); // Ensure clean slate

      try {
        map.addSource('service-area', { type: 'geojson', data: sourceData });
        map.addLayer({
          id: 'service-area-fill',
          type: 'fill',
          source: 'service-area',
          paint: {
            'fill-color': '#2563eb',
            'fill-opacity': 0.25,
          },
        });
        map.addLayer({
          id: 'service-area-outline',
          type: 'line',
          source: 'service-area',
          paint: {
            'line-color': '#2563eb',
            'line-width': 2,
          },
        });
        const b = getBoundsFromServiceArea(normalized);
        if (b && !cancelled) {
          map.fitBounds(b, { padding: 40, animate: false });
        }
      } catch {
        // ignore race condition errors
      }
    };

    const handleLoad = () => addLayer();

    if (map.isStyleLoaded && map.isStyleLoaded()) {
      addLayer();
    } else {
      map.on('load', handleLoad);
    }

    return () => {
      cancelled = true;
      try {
        map.off && map.off('load', handleLoad);
      } catch {}
      cleanup();
    };
  }, [serviceArea, markers]);

  // For readers without a scroll wheel or pinch: the buttons zoom around the
  // map's centre, and count as using the map so a later fit keeps their view.
  const zoomBy = (direction: 1 | -1) => {
    const map = mapLibreMap.current;
    if (!map) return;

    userInteractedRef.current = true;
    if (direction > 0) map.zoomIn();
    else map.zoomOut();
  };

  return (
    <div className="relative size-full">
      {mapError ? (
        <MapErrorFallback error={mapError} />
      ) : (
        <>
          <div
            ref={mapContainer}
            data-testid="search-map"
            className="size-full"
          ></div>
          <div
            role="group"
            aria-label={t('map.controls_label', { defaultValue: 'Map zoom' })}
            data-testid="map-zoom-controls"
            data-map-control=""
            className="bg-card/95 text-card-foreground absolute top-2 right-2 flex flex-col overflow-hidden rounded-md border shadow-sm print:hidden"
          >
            <button
              type="button"
              onClick={() => zoomBy(1)}
              aria-label={t('map.zoom_in', { defaultValue: 'Zoom in' })}
              title={t('map.zoom_in', { defaultValue: 'Zoom in' })}
              className={ZOOM_BUTTON}
            >
              <Plus aria-hidden className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => zoomBy(-1)}
              aria-label={t('map.zoom_out', { defaultValue: 'Zoom out' })}
              title={t('map.zoom_out', { defaultValue: 'Zoom out' })}
              className={cn(ZOOM_BUTTON, 'border-t')}
            >
              <Minus aria-hidden className="size-4" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
