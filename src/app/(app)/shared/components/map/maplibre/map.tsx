'use client';

import { Loader2, Minus, Plus, X } from 'lucide-react';
import mapLibreGl, {
  AttributionControl,
  LngLatBounds,
  Marker,
  Popup,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Protocol } from 'pmtiles';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import {
  HEADER_ID,
  MAPLIBRE_STYLE_URL,
} from '@/app/(app)/shared/lib/constants';
import { cn } from '@/app/(app)/shared/lib/utils';
import { createLogger } from '@/lib/logger';
import { isValidCoordinate } from '@/utils/isValidCoordinate';

import { MapErrorFallback } from '../map-error-fallback';
import {
  MarkerDef,
  SEARCH_AREA_COLOR,
  SEARCH_AREA_FILL_OPACITY,
  SEARCH_RADIUS_COLOR,
  SEARCH_RADIUS_FILL_OPACITY,
  SEARCH_RADIUS_LINE_OPACITY,
  SEARCH_REACH_COLOR,
  SEARCH_REACH_DASH,
  SEARCH_REACH_FILL_OPACITY,
  ServiceAreaGeoJSON,
  getBoundsFromServiceArea,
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
  setSelectedPlace,
} from './points-layer';

const log = createLogger('maplibre');

type LocationKind = 'user' | 'search';

/**
 * The visitor's device (green) or the searched point (yellow), in the results'
 * own shape: a dot among result circles, a pin among result pins.
 */
const createLocationMarker = (kind: LocationKind, asDot: boolean) => {
  const testId = kind === 'user' ? 'map-user-location' : 'map-search-location';

  if (asDot) {
    const element = document.createElement('div');
    element.className = `location-dot location-dot-${kind}`;
    element.dataset.testid = testId;
    element.dataset.shape = 'dot';
    return new Marker({ element });
  }

  const marker = new Marker();
  const element = marker.getElement();
  element.classList.add(
    kind === 'user' ? 'users-location-marker' : 'search-location-marker',
  );
  element.dataset.testid = testId;
  element.dataset.shape = 'pin';
  return marker;
};

/** What a reader does to the map, as opposed to a fit or a popup moving it. */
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

/** Space between a result scrolled to and the header above it. */
const RESULT_SCROLL_GAP_PX = 12;

/** How much of the top of the window the header covers: all of it when sticky (per tenant). */
const getHeaderOverlap = () => {
  const header = document.getElementById(HEADER_ID);
  if (!header) return 0;

  const { position } = getComputedStyle(header);
  return position === 'sticky' || position === 'fixed'
    ? header.getBoundingClientRect().height
    : 0;
};

const scrollToResult = (id: string) => {
  setTimeout(() => {
    const result = document.getElementById(id);
    if (!result) return;

    // Read when scrolling: the header can change height with the window.
    document.documentElement.style.setProperty(
      '--result-scroll-margin',
      `${getHeaderOverlap() + RESULT_SCROLL_GAP_PX}px`,
    );
    result.scrollIntoView();
  });
};

const getCoreBounds = (coordinates: [number, number][]) => {
  const extent = getCoreExtent(coordinates);

  return extent ? new LngLatBounds(extent[0], extent[1]) : new LngLatBounds();
};

type MapProps = {
  center?: [number, number];
  zoom?: number;
  markers: MarkerDef[];
  /** The visitor's device, when they have allowed it. */
  usersLocation?: [number, number] | null;
  /** Leave the device out of the fit: the search map, as it can be far away. */
  disableUserLocation?: boolean;
  /** The point the search was made from: shown, and part of the first fit. */
  searchLocation?: [number, number] | null;
  /**
   * An area search whose outline is still loading: the view waits for it, so
   * it moves once, to the area, under a veil.
   */
  awaitSearchArea?: boolean;
  serviceArea?: ServiceAreaGeoJSON;
  points?: MarkerDef[];
  /** Outline of the area the search is filtered to: drawn under the results, and the view fits it. */
  searchArea?: ServiceAreaGeoJSON;
  /**
   * What `searchArea` is: a Region's outline (blue), or the circle a point
   * search's radius covers (yellow, as its point). Either frames the view.
   */
  searchAreaKind?: 'region' | 'radius';
  /** The area grown by the search radius: drawn lighter under the area, and the view fits it instead. */
  searchReach?: ServiceAreaGeoJSON;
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
  searchLocation,
  awaitSearchArea = false,
  serviceArea,
  points,
  searchArea,
  searchAreaKind = 'region',
  searchReach,
}: MapProps) {
  const { t } = useTranslation('common');
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapLibreMap = useRef<any>(null);
  const _markers = useRef<maplibregl.Marker[]>([]);
  const popupDialogRef = useRef<HTMLDivElement>(null);
  const restoreFocusOnCloseRef = useRef(true);
  const pointPopupRef = useRef<maplibregl.Popup | null>(null);
  // A circle is known by its place: the uploaded locations outlive a page change.
  const pointsByPlaceRef = useRef(new globalThis.Map<string, MarkerDef>());
  const lastFitKeyRef = useRef<string | null>(null);
  // The rest of a search's points load after its page's; a reader who has used
  // the map by then keeps their view.
  const lastMarkersKeyRef = useRef<string | null>(null);
  const userInteractedRef = useRef(false);
  // With an area, the area frames the view, not the results.
  const hasSearchAreaRef = useRef(Boolean(searchArea));

  const [activePopup, setActivePopup] = useState<{
    element: HTMLElement;
    popup: any;
    popupId: string;
    label: string;
    closePopup: () => void;
    fitInMap: () => void;
  } | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [isMapLoaded, setIsMapLoaded] = useState(false);
  // The outline the view last moved to: until the current one, a veil.
  const [fittedArea, setFittedArea] = useState<ServiceAreaGeoJSON | null>(null);
  const isAreaVeilShown =
    awaitSearchArea || Boolean(searchArea && fittedArea !== searchArea);

  /** Every move of the view to show the search: counted for e2e tests. */
  const fitView = (
    map: maplibregl.Map,
    bounds: maplibregl.LngLatBoundsLike,
    options: maplibregl.FitBoundsOptions,
  ) => {
    map.fitBounds(bounds, options);
    const element = mapContainer.current;
    if (element) {
      element.dataset.fitCount = String(
        Number(element.dataset.fitCount ?? 0) + 1,
      );
    }
  };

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
    // Fits are counted per map: a new one starts again.
    delete mapContainer.current?.dataset.fitCount;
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
        fitInMap: () => {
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

          if (overflowX || overflowY) map.panBy([overflowX, overflowY]);
        },
      });
    });

    popup.on('close', () => {
      if (mapLibreMap.current) setSelectedPlace(mapLibreMap.current, null);
      setActivePopup(null);
      if (restoreFocusOnCloseRef.current) {
        requestAnimationFrame(restoreFocus);
      }
    });

    return popup;
  };

  // Only a device that frames the view reruns the fit when it arrives.
  const fittedUsersLocation = disableUserLocation ? null : usersLocation;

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

          scrollToResult(m.id);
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

    // The searched point frames the view with the results, and the device on
    // maps that don't leave it out.
    const hasSearchLocation = isValidCoordinate(searchLocation);
    if (hasSearchLocation) bounds.extend(searchLocation!);
    const hasFittedUser = isValidCoordinate(fittedUsersLocation);
    if (hasFittedUser) bounds.extend(fittedUsersLocation!);

    // Points hold every result, so turning the list's page only swaps which of
    // them are dark: the same places, which must not move the map under the
    // reader. Compared by place, as a shared address's id changes with the page,
    // and by signature, as sorting 10,000 places on every change is too slow.
    const fitKey = points
      ? `${toPlacesSignature(points)}|${searchLocation?.join() ?? ''}|${fittedUsersLocation?.join() ?? ''}`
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

    // The area's outline frames an area search: fitting the results first
    // would move the map twice. Forgotten, so a failed outline still fits them.
    if (awaitSearchArea) {
      lastFitKeyRef.current = null;
      return;
    }

    if (isSameSet || keepsUserView || hasSearchAreaRef.current) return;

    const fittedCount =
      _markers.current.length +
      (points?.length ?? 0) +
      (hasSearchLocation ? 1 : 0) +
      (hasFittedUser ? 1 : 0);

    // A few distant results shouldn't zoom every search out to the continent.
    // The list's markers are among the points, so the points alone frame them.
    const fitTarget = points
      ? getCoreBounds(
          points.flatMap((point) =>
            isValidCoordinate(point.coordinates) ? [point.coordinates] : [],
          ),
        )
      : bounds;

    if (points && hasSearchLocation) fitTarget.extend(searchLocation!);
    if (points && hasFittedUser) fitTarget.extend(fittedUsersLocation!);

    if (!fitTarget.isEmpty()) {
      userInteractedRef.current = false;
      if (fittedCount > 0 && fittedCount <= 2) {
        fitView(mapLibreMap.current, fitTarget, {
          padding: 50,
          animate: false,
          maxZoom: 15, // Zoom level for single or two markers
        });
      } else if (fittedCount > 0) {
        fitView(mapLibreMap.current, fitTarget, {
          padding: 50,
          animate: false,
          maxZoom: 13, // Add maximum zoom constraint for multiple locations
        });
      } else {
        fitView(mapLibreMap.current, fitTarget, {
          zoom: zoom,
          animate: false,
          maxZoom: 12, // Add maximum zoom constraint for fallback
        });
      }
    }
  }, [
    markers,
    points,
    searchLocation,
    fittedUsersLocation,
    awaitSearchArea,
    zoom,
  ]);

  // Their own markers, so the device's position, which arrives on its own
  // time, adds its dot without redrawing or refitting the results.
  const hasPoints = Boolean(points);
  useEffect(() => {
    const map: maplibregl.Map | null = mapLibreMap.current;
    if (!map) return;

    const locations: [LocationKind, [number, number] | null | undefined][] = [
      ['search', searchLocation],
      // Added last, so it sits above the searched point.
      ['user', usersLocation],
    ];
    const added = locations.flatMap(([kind, coordinates]) => {
      if (!isValidCoordinate(coordinates)) return [];

      const marker = createLocationMarker(kind, hasPoints)
        .setLngLat(coordinates)
        .addTo(map);
      applyMarkerSemantics(marker.getElement(), false);
      return [marker];
    });

    return () => added.forEach((marker) => marker.remove());
  }, [searchLocation, usersLocation, hasPoints, center, zoom]);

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
    if (!map) return;

    return bindPointEvents(map, (placeKey, coordinates) => {
      const point = pointsByPlaceRef.current.get(placeKey);
      if (!point || !hasPopup(point)) return;

      scrollToResult(point.id);
      restoreFocusOnCloseRef.current = false;
      pointPopupRef.current?.remove();
      _markers.current.forEach((marker) => marker.getPopup()?.remove());
      restoreFocusOnCloseRef.current = true;

      pointPopupRef.current = createResourcePopup(point, () => {
        map.getCanvas().focus();
      })
        .setLngLat(coordinates)
        .addTo(map);
    });
  }, [center, zoom]);

  useEffect(() => {
    const map: maplibregl.Map | null = mapLibreMap.current;
    if (!map || !isMapLoaded) return;

    const cleanup = () => {
      mapContainer.current?.removeAttribute('data-search-area');
      mapContainer.current?.removeAttribute('data-search-radius');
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
    if (!normalized) {
      setFittedArea(searchArea);
      return;
    }
    const reach = searchReach
      ? normalizeServiceArea(structuredClone(searchReach))
      : null;
    const isRadius = searchAreaKind === 'radius';
    const areaColor = isRadius ? SEARCH_RADIUS_COLOR : SEARCH_AREA_COLOR;
    const areaFillOpacity = isRadius
      ? SEARCH_RADIUS_FILL_OPACITY
      : SEARCH_AREA_FILL_OPACITY;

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
            'fill-color': areaColor,
            'fill-opacity': areaFillOpacity,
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
            'line-color': areaColor,
            'line-width': 2,
            'line-opacity': isRadius ? SEARCH_RADIUS_LINE_OPACITY : 0.8,
            ...(isRadius && { 'line-dasharray': SEARCH_REACH_DASH }),
          },
        },
        beforeId,
      );

      const bounds = getBoundsFromServiceArea(reach ?? normalized);
      if (bounds) {
        userInteractedRef.current = false;
        fitView(map, bounds, { padding: 40, animate: false });
      }
      // The canvas has no DOM: tests read that the outlines are drawn here.
      mapContainer.current?.setAttribute(
        isRadius ? 'data-search-radius' : 'data-search-area',
        'shown',
      );
      if (reach) {
        mapContainer.current?.setAttribute('data-search-reach', 'shown');
      }
    } catch (err) {
      log.warn({ err }, 'Failed to draw the search area');
    }
    // Drawn or not, the view won't move for it again: the veil can go.
    setFittedArea(searchArea);

    return cleanup;
  }, [searchArea, searchReach, searchAreaKind, isMapLoaded]);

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
          {/* Hides the one move to a searched area, so it isn't a surprise. It
              fades in late, so an outline from the cache never flashes it. */}
          <div
            data-testid="map-area-loading"
            data-shown={isAreaVeilShown}
            aria-hidden={!isAreaVeilShown}
            className={cn(
              'pointer-events-none absolute inset-0 flex items-center justify-center rounded-[inherit] bg-black/45 transition-opacity duration-200',
              isAreaVeilShown ? 'opacity-100 delay-150' : 'opacity-0',
            )}
          >
            <span
              role="status"
              className="flex flex-col items-center gap-3 text-lg font-medium text-white drop-shadow"
            >
              <Loader2 aria-hidden className="size-10 animate-spin" />
              {isAreaVeilShown &&
                t('map.loading_area', { defaultValue: 'Loading area…' })}
            </span>
          </div>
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
