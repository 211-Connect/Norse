'use client';

import { Minus, Plus, X } from 'lucide-react';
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
import { createPortal } from 'react-dom';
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
  getPopupContent,
  hasPopup,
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
  setSelectedPlace,
} from './points-layer';

const log = createLogger('maplibre');

/** The user's pin next to result circles: smaller, so it doesn't hide them. */
const COMPACT_MARKER_SCALE = 0.72;

/** What a reader does to the map, as opposed to a fit or a popup moving it. */
/** Waits out the gap between two cards so the map does not bounce back and forth. */
const HOVER_RESTORE_DELAY_MS = 150;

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

const POPUP_MAP_MARGIN_PX = 8;
const POPUP_WIDTH_PX = 240;
const SITE_POPUP_WIDTH_PX = 320;

const getPopupOverflow = (
  start: number,
  end: number,
  mapStart: number,
  mapEnd: number,
) =>
  Math.max(0, end + POPUP_MAP_MARGIN_PX - mapEnd) ||
  Math.min(0, start - POPUP_MAP_MARGIN_PX - mapStart);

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
  const popupDialogRef = useRef<HTMLDivElement>(null);
  const restoreFocusOnCloseRef = useRef(true);
  const pointPopupRef = useRef<maplibregl.Popup | null>(null);
  const pinLabelRef = useRef<maplibregl.Popup | null>(null);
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
  } | null>(null);
  // With an area, the area frames the view, not the results.
  const hasSearchAreaRef = useRef(Boolean(searchArea));

  const [activePopup, setActivePopup] = useState<{
    element: HTMLElement;
    popup: any;
    popupId: string;
    label: string;
    closePopup: () => void;
    fitInMap: (pan?: boolean) => void;
  } | null>(null);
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

  useEffect(() => {
    if (!activePopup) return;

    requestAnimationFrame(() => {
      activePopup.fitInMap();
      // Focus the dialog, not the close button: script focus on a button paints
      // its focus ring even after a mouse click. Tab still reaches the button.
      popupDialogRef.current?.focus();
    });
  }, [activePopup]);

  const goToResult = (id: string) => {
    if (document.getElementById(id)) scrollToResult(id, setPickedCardId);
    else setPinPageRequest(id);
  };

  const hidePinLabel = () => {
    pinLabelRef.current?.remove();
    pinLabelRef.current = null;
    setPinHoveredCardIds((current) => (current.length ? [] : current));
  };

  const showPinLabel = (point: MarkerDef, coordinates: [number, number]) => {
    const map = mapLibreMap.current;
    if (!map) return;

    pinLabelRef.current?.remove();
    setPinHoveredCardIds(point.memberIds ?? [point.cardId ?? point.id]);
    const text = point.label?.trim();
    if (!text) return;

    const element = document.createElement('div');
    element.className =
      'bg-card text-card-foreground max-w-[14rem] truncate rounded-md border px-2 py-1 text-xs font-medium shadow-sm';
    element.textContent = text;
    pinLabelRef.current = new Popup({
      closeButton: false,
      closeOnClick: false,
      focusAfterOpen: false,
      anchor: 'bottom',
      offset: 14,
      maxWidth: 'none',
    })
      .setLngLat(coordinates)
      .setDOMContent(element)
      .addTo(map);
    pinLabelRef.current.getElement().style.pointerEvents = 'none';
  };

  const createResourcePopup = (m: MarkerDef, restoreFocus: () => void) => {
    const popupDiv = document.createElement('div');
    const popup = new Popup({
      focusAfterOpen: false,
      closeButton: false,
      maxWidth: 'none',
    }).setDOMContent(popupDiv);

    popup.on('open', () => {
      if (mapLibreMap.current && isValidCoordinate(m.coordinates)) {
        setSelectedPlace(mapLibreMap.current, toPlaceKey(m.coordinates!));
      }
      setActivePopup({
        element: popupDiv,
        popup: getPopupContent(m),
        popupId: `map-popup-${m.id}`,
        label: m.label?.trim() || 'resource',
        closePopup: () => {
          restoreFocusOnCloseRef.current = true;
          popup.remove();
        },
        fitInMap: (pan = true) => {
          const map = mapLibreMap.current;
          if (!map) return;

          const mapRect = map.getContainer().getBoundingClientRect();

          // A wider popup wraps a site's resource names less, so its list stays
          // short. A list longer than the map itself is the only one that scrolls.
          const width =
            (m.count ?? 1) > 1 ? SITE_POPUP_WIDTH_PX : POPUP_WIDTH_PX;
          popupDiv.style.width = `${Math.min(width, mapRect.width - 2 * POPUP_MAP_MARGIN_PX)}px`;
          popupDiv.style.setProperty(
            '--map-popup-max-height',
            `${mapRect.height - 2 * POPUP_MAP_MARGIN_PX}px`,
          );
          // MapLibre placed the popup while it was empty. Now it has a real size.
          popup.setLngLat(popup.getLngLat());

          const rect = popup.getElement().getBoundingClientRect();
          const overflowX = getPopupOverflow(
            rect.left,
            rect.right,
            mapRect.left,
            mapRect.right,
          );
          const overflowY = getPopupOverflow(
            rect.top,
            rect.bottom,
            mapRect.top,
            mapRect.bottom,
          );

          if (pan && (overflowX || overflowY)) {
            map.panBy([overflowX, overflowY]);
          }
        },
      });
    });

    popup.on('close', () => {
      if (mapLibreMap.current) {
        setSelectedPlace(mapLibreMap.current, null);
      }
      setActivePopup((current) =>
        current?.element === popupDiv ? null : current,
      );
      if (restoreFocusOnCloseRef.current) {
        requestAnimationFrame(restoreFocus);
      }
    });

    return popup;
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
      const popupId = `map-popup-${m.id}`;

      const hasValidCoordinates = isValidCoordinate(m.coordinates);

      if (hasValidCoordinates) {
        marker.setLngLat(m.coordinates!);
        if (hasPopup(m)) {
          markerElement.style.cursor = 'pointer';
          markerElement.setAttribute('tabindex', '0');
          markerElement.setAttribute('role', 'button');
          markerElement.setAttribute(
            'aria-label',
            `Map marker for ${markerLabel}`,
          );
          markerElement.setAttribute('aria-haspopup', 'dialog');
          markerElement.setAttribute('aria-controls', popupId);
          markerElement.removeAttribute('aria-disabled');
        } else {
          markerElement.removeAttribute('tabindex');
          markerElement.removeAttribute('role');
          markerElement.removeAttribute('aria-label');
          markerElement.removeAttribute('aria-haspopup');
          markerElement.removeAttribute('aria-controls');
          markerElement.setAttribute('aria-disabled', 'true');
        }
        markerElement.classList.add('custom-marker');
        if (points) {
          markerElement.dataset.testid = 'map-point';
          markerElement.dataset.resources = String(m.count ?? 1);
        }
        markerElement.addEventListener('mouseenter', () => {
          if (m.coordinates) showPinLabel(m, m.coordinates);
        });
        markerElement.addEventListener('mouseleave', hidePinLabel);
        markerElement.addEventListener('click', () => {
          // Built on first use. MapLibre's click handler on the map runs after
          // this one, as the event bubbles, and opens it.
          if (hasPopup(m) && !marker.getPopup()) {
            marker.setPopup(
              createResourcePopup(m, () => {
                markerElement.focus();
              }),
            );
          }

          goToResult(m.cardId ?? m.id);
          restoreFocusOnCloseRef.current = false;
          pointPopupRef.current?.remove();
          _markers.current?.forEach((otherMarker) => {
            if (otherMarker !== marker) {
              const otherPopup = otherMarker.getPopup();
              if (otherPopup && otherPopup.isOpen()) {
                otherPopup.remove();
              }
            }
          });
          restoreFocusOnCloseRef.current = true;
        });
        markerElement.addEventListener('keydown', (event) => {
          if (!hasPopup(m)) return;

          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            markerElement.click();
          }

          if (event.key === 'Escape' && marker.getPopup()?.isOpen()) {
            event.preventDefault();
            restoreFocusOnCloseRef.current = true;
            marker.getPopup()?.remove();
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
          padding: 50,
          animate: false,
          maxZoom: 15, // Zoom level for single or two markers
        });
      } else if (fittedCount > 0) {
        mapLibreMap.current.fitBounds(fitTarget, {
          padding: 50,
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

    pointPopupRef.current?.remove();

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
      if (!hoverRestoreRef.current && !map.getBounds().contains(target)) {
        movedDuringHoverRef.current = false;
        hoverRestoreRef.current = {
          center: map.getCenter(),
          zoom: map.getZoom(),
        };
      }
      const origin = hoverRestoreRef.current;
      if (origin) {
        const view = origin.center;
        const spanLng = Math.abs(targetLng - view.lng);
        const spanLat = Math.abs(targetLat - view.lat);
        const reach = Math.max(spanLng, spanLat) * 1.15;
        if (!map.getBounds().contains(target)) {
          const wider = map.cameraForBounds(
            [
              [view.lng - reach, view.lat - reach],
              [view.lng + reach, view.lat + reach],
            ],
            { padding: 40, maxZoom: origin.zoom },
          );
          if (wider?.zoom !== undefined) {
            map.easeTo({ center: view, zoom: wider.zoom, duration: 300 });
          }
        }
      }
    }

    return () => {
      mapContainer.current?.removeAttribute('data-linked-place');
      setLinkedPlace(map, null);
    };
  }, [hoveredCardId, points, isMapLoaded]);

  useEffect(() => {
    const map: maplibregl.Map | null = mapLibreMap.current;
    if (!map || !isMapLoaded || hoveredCardId) return;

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
        { center: origin.center, zoom: origin.zoom, duration: 300 },
        { restoring: origin },
      );
    }, HOVER_RESTORE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [hoveredCardId, isMapLoaded]);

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
      (placeKey, coordinates) => {
        const point = pointsByPlaceRef.current.get(placeKey);
        if (!point || !hasPopup(point)) return;

        if (!point.inList) {
          hidePinLabel();
          setPinPageRequest(point.memberIds?.[0] ?? point.id);
          return;
        }

        hidePinLabel();
        goToResult(point.cardId ?? point.id);
        restoreFocusOnCloseRef.current = false;
        pointPopupRef.current?.remove();
        _markers.current.forEach((marker) => marker.getPopup()?.remove());
        restoreFocusOnCloseRef.current = true;

        pointPopupRef.current = createResourcePopup(point, () => {
          map.getCanvas().focus();
        })
          .setLngLat(coordinates)
          .addTo(map);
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
          {activePopup &&
            createPortal(
              <div
                id={activePopup.popupId}
                ref={popupDialogRef}
                tabIndex={-1}
                className="outline-none"
                role="dialog"
                aria-modal="false"
                aria-label={`${activePopup.label} details`}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    activePopup.closePopup();
                  }
                }}
              >
                <div className="relative">
                  <button
                    type="button"
                    aria-label={`Close details for ${activePopup.label}`}
                    className="text-muted-foreground ring-offset-background hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring absolute top-1.5 right-1.5 z-10 flex size-7 items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                    onClick={activePopup.closePopup}
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                  {activePopup.popup}
                </div>
              </div>,
              activePopup.element,
            )}
        </>
      )}
    </div>
  );
}
