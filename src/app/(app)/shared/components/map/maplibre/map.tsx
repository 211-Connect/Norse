'use client';

import { MAP_TAP_THROUGH_EVENT } from '@/app/(app)/shared/lib/constants';
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  LocateFixed,
  Minus,
  Plus,
} from 'lucide-react';
import mapLibreGl, {
  AttributionControl,
  LngLatBounds,
  Marker,
  PaddingOptions,
  Point,
  Popup,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Protocol } from 'pmtiles';
import { useAtomValue, useSetAtom } from 'jotai';
import { useCallback, useEffect, useRef, useState } from 'react';

import { cameraDuration } from './camera-duration';
import { measureControlPadding, withClearBorder } from './control-padding';
import { FIRST_FRAME_WAIT_MS } from './first-frame-wait';
import { createPortal, flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { MAPLIBRE_STYLE_URL } from '@/app/(app)/shared/lib/constants';
import { scrollToResult } from '@/app/(app)/shared/lib/scroll-to-result';
import { cn } from '@/app/(app)/shared/lib/utils';
import {
  hoveredCardIdAtom,
  openCardIdAtom,
  pickedCardIdAtom,
  pinHoveredCardIdsAtom,
  pinPageRequestAtom,
} from '@/app/(app)/shared/store/map-link';
import { resultsViewAtom } from '@/app/(app)/shared/store/results';
import { createLogger } from '@/lib/logger';
import { isValidCoordinate } from '@/utils/isValidCoordinate';

import { pagerCardIds, pagerLabel, stepPager } from './pin-pager';
import { useLocationBubble } from './use-location-bubble';
import { forgetCamera, keepCamera, keptCamera } from './kept-camera';
import { MapErrorFallback } from '../map-error-fallback';
import {
  MarkerDef,
  SEARCH_AREA_COLOR,
  SEARCH_AREA_FILL_OPACITY,
  searchRadiusColor,
  SEARCH_RADIUS_FILL_OPACITY,
  SEARCH_RADIUS_LINE_OPACITY,
  SEARCH_REACH_COLOR,
  SEARCH_REACH_DASH,
  SEARCH_REACH_FILL_OPACITY,
  ServiceAreaGeoJSON,
  getBoundsFromServiceArea,
  getCentralExtent,
  getCoreExtent,
  getPersonExtent,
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
  pointAt,
} from './points-layer';

const log = createLogger('maplibre');

type LocationKind = 'user' | 'search';

/** The visitor's device (green) or the searched point (yellow). */
const createLocationMarker = (kind: LocationKind) => {
  const element = document.createElement('div');
  element.className = `location-dot location-dot-${kind}`;
  element.dataset.testid =
    kind === 'user' ? 'map-user-location' : 'map-search-location';
  return new Marker({ element });
};

/** A result on a map without canvas circles: a resource page, favorites. */
const createResultDot = () => {
  const element = document.createElement('div');
  element.className = 'result-dot';
  element.dataset.testid = 'map-result-dot';

  return element;
};

/** What a reader does to the map, as opposed to a fit or a popup moving it. */
/** Waits out the gap between two cards so the map does not bounce back and forth. */
const CARD_EASE_MS = 700;
const CARD_FRAME_MAX_ZOOM = 15;
const PIN_CARD_REACH_PX = 14;
const PIN_CARD_BRIDGE_PX = 8;
const ATTRIBUTION_OPEN_MS = 5000;

const OFF_FRAME_ZOOM = 0.05;
const OFF_FRAME_PX = 8;

type Frame = {
  bounds: LngLatBounds;
  options: {
    padding: number | PaddingOptions;
    maxZoom?: number;
    zoom?: number;
  };
};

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
  'hover:bg-accent focus-visible:ring-ring flex size-8 max-md:size-11 items-center justify-center transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset';

const PIN_CLEARANCE_PX = 12;

/** The point a result card stands for: its own pin, or the shared address it is at. */
const findLinkedPoint = (points: MarkerDef[], cardId: string) =>
  points.find((point) => (point.cardId ?? point.id) === cardId) ??
  points.find((point) => point.memberIds?.includes(cardId)) ??
  points.find((point) => point.id === cardId);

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
  /** Frame the view on the results nearest their centre, leaving far outliers out. */
  fitCentral?: boolean;
  frameKey?: string;
  frameReady?: boolean;
  framePoints?: [number, number][];
  /** Given, a tap on a pin opens this over the map and does not move to the list. */
  renderPinCard?: (cardId: string, onLeave: () => void) => React.ReactNode;
  /** A mouse opens the pin card by hovering, and a click keeps its own action. */
  pinCardOnHover?: boolean;
  /** Where the person searches from: kept in the framed view. */
  framePerson?: number[] | null;
  /** v2 search: slower camera moves over long distances, and credits that fold away. */
  isV2?: boolean;
  onAddLocation?: (coordinates: [number, number]) => void;
};

const SEARCH_AREA_SOURCE_ID = 'search-area';
const SEARCH_AREA_FILL_ID = 'search-area-fill';
const SEARCH_AREA_OUTLINE_ID = 'search-area-outline';
const SEARCH_REACH_SOURCE_ID = 'search-reach';
const SEARCH_REACH_FILL_ID = 'search-reach-fill';
const SEARCH_REACH_OUTLINE_ID = 'search-reach-outline';

// Allows maplibre to load pmtiles from a single hosted file
// https://docs.protomaps.com/pmtiles/maplibre
const STYLE_RETRY_LIMIT = 3;
const STYLE_RETRY_MS = 1000;
const MAP_RETRY_LIMIT = 2;
const MAP_RETRY_MS = 2000;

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
  fitCentral = false,
  frameKey,
  frameReady = true,
  framePoints,
  renderPinCard,
  pinCardOnHover = false,
  framePerson,
  isV2 = false,
  onAddLocation,
}: MapProps) {
  const { t } = useTranslation('common');
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapLibreMap = useRef<any>(null);
  const _markers = useRef<maplibregl.Marker[]>([]);
  const pinLabelRef = useRef<maplibregl.Popup | null>(null);
  const pinLabelInteractiveRef = useRef(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideFrameRef = useRef<number | null>(null);
  const pointerOnPinCardRef = useRef(false);
  const hasPinCardRef = useRef(Boolean(renderPinCard) && !pinCardOnHover);
  const hoverCardRef = useRef(Boolean(renderPinCard) && pinCardOnHover);
  const pinCardRef = useRef<maplibregl.Popup | null>(null);
  const openedPinIdRef = useRef<string | null>(null);
  const [pinCard, setPinCard] = useState<{
    cardIds: string[];
    index: number;
    element: HTMLDivElement;
    coordinates: [number, number];
  } | null>(null);
  const setPickedCardId = useSetAtom(pickedCardIdAtom);
  const setOpenCardId = useSetAtom(openCardIdAtom);
  const setPinHoveredCardIds = useSetAtom(pinHoveredCardIdsAtom);
  const setPinPageRequest = useSetAtom(pinPageRequestAtom);
  const setResultsView = useSetAtom(resultsViewAtom);
  const hoveredCardId = useAtomValue(hoveredCardIdAtom);
  const openCardId = useAtomValue(openCardIdAtom);
  const shownCardIdRef = useRef<string | null>(null);
  // A circle is known by its place: the uploaded locations outlive a page change.
  const pointsByPlaceRef = useRef(new globalThis.Map<string, MarkerDef>());
  const lastFitKeyRef = useRef<string | null>(null);
  // The rest of a search's points load after its page's; a reader who has used
  // the map by then keeps their view.
  const lastMarkersKeyRef = useRef<string | null>(null);
  const userInteractedRef = useRef(false);
  const movedWhileOpenRef = useRef(false);
  const restoringOriginRef = useRef<unknown>(null);
  const cardRestoreRef = useRef<{
    center: maplibregl.LngLat;
    zoom: number;
  } | null>(null);
  const frameKeyRef = useRef(frameKey);
  const framedKeyRef = useRef<string | null>(null);
  const lastFrameRef = useRef<Frame | null>(null);
  const [isFramed, setFramed] = useState(false);
  const [hasBeenReady, setBeenReady] = useState(false);
  const [isWaitOver, setWaitOver] = useState(false);
  const [isOffFrame, setOffFrame] = useState(false);
  const [sizeTick, setSizeTick] = useState(0);
  const isGated = frameKey !== undefined;
  const isHidden = isGated && !isWaitOver && !(isFramed && hasBeenReady);
  const isRefreshing = isGated && !frameReady && !isHidden;
  // Ungated, an area frames the view, not the results. A gated map frames its
  // top results with the area's outline; a radius outline is only drawn.
  const framedArea =
    isGated && searchAreaKind === 'radius' ? undefined : searchArea;
  const hasSearchAreaRef = useRef(Boolean(framedArea));
  const framedOutline = framedArea && (searchReach ?? framedArea);
  const framedOutlineRef = useRef<ServiceAreaGeoJSON | undefined>(undefined);

  useEffect(() => {
    frameKeyRef.current = frameKey;
  }, [frameKey]);

  useEffect(() => {
    hasPinCardRef.current = Boolean(renderPinCard) && !pinCardOnHover;
    hoverCardRef.current = Boolean(renderPinCard) && pinCardOnHover;
    if (!renderPinCard) pinCardRef.current?.remove();
  }, [renderPinCard, pinCardOnHover]);

  useEffect(() => {
    if (frameReady) setBeenReady(true);
  }, [frameReady]);

  useEffect(() => {
    if (!isGated) return;
    const timer = window.setTimeout(
      () => setWaitOver(true),
      FIRST_FRAME_WAIT_MS,
    );
    return () => window.clearTimeout(timer);
  }, [isGated]);

  const moveDuration = (
    center: maplibregl.LngLatLike | undefined,
    zoomTo: number | undefined,
  ) => {
    const map: maplibregl.Map | null = mapLibreMap.current;
    if (!isV2 || !map || !center) return CARD_EASE_MS;
    const from = map.project(map.getCenter());
    const to = map.project(center);
    const { clientWidth, clientHeight } = map.getContainer();
    const screen = Math.max(clientWidth, clientHeight) || 1;
    return cameraDuration(
      Math.hypot(to.x - from.x, to.y - from.y) / screen,
      (zoomTo ?? map.getZoom()) - map.getZoom(),
    );
  };

  const framePadding = () => {
    const element = mapContainer.current;
    if (!isV2) return measureControlPadding(element);
    return withClearBorder(measureControlPadding(element, 0), {
      width: element?.clientWidth ?? 0,
      height: element?.clientHeight ?? 0,
    });
  };

  const fitFrame = (
    bounds: LngLatBounds,
    options: Frame['options'],
    animate = false,
  ) => {
    userInteractedRef.current = false;
    lastFrameRef.current = { bounds, options };
    framedKeyRef.current = frameKeyRef.current ?? null;
    setOffFrame(false);
    setFramed(true);
    const camera = animate
      ? mapLibreMap.current?.cameraForBounds(bounds, options)
      : undefined;
    mapLibreMap.current?.fitBounds(bounds, {
      ...options,
      animate,
      ...(animate && {
        duration: moveDuration(camera?.center, camera?.zoom),
      }),
    });
    const element = mapContainer.current;
    if (element) {
      element.dataset.fitCount = String(
        Number(element.dataset.fitCount ?? 0) + 1,
      );
    }
    const kept = keptCamera(frameKeyRef.current ?? '');
    if (kept) {
      userInteractedRef.current = true;
      mapLibreMap.current?.jumpTo(kept);
    }
  };

  const leaveMap = () => {
    const map = mapLibreMap.current;
    if (!map) return;
    const { lng, lat } = map.getCenter();
    keepCamera(frameKeyRef.current ?? '', {
      center: [lng, lat],
      zoom: map.getZoom(),
    });
  };

  const panClearOfCard = (coordinates: [number, number], card: HTMLElement) => {
    const map: maplibregl.Map | null = mapLibreMap.current;
    const container = mapContainer.current;
    if (!map || !container) return;
    const box = container.getBoundingClientRect();
    const padding = measureControlPadding(container, 0);
    const top = padding.top ?? 0;
    const cardBox = card.getBoundingClientRect();
    const { x, y } = map.project(coordinates);
    const isInView =
      x >= PIN_CLEARANCE_PX &&
      x <= box.width - PIN_CLEARANCE_PX &&
      y >= top + PIN_CLEARANCE_PX &&
      y <= box.height - PIN_CLEARANCE_PX;
    const isCovered =
      box.left + x > cardBox.left - PIN_CLEARANCE_PX &&
      box.left + x < cardBox.right + PIN_CLEARANCE_PX &&
      box.top + y > cardBox.top - PIN_CLEARANCE_PX &&
      box.top + y < cardBox.bottom + PIN_CLEARANCE_PX;
    if (isInView && !isCovered) return;
    const bottom = cardBox.top - box.top;
    map.easeTo({
      center: coordinates,
      offset: [0, (top + bottom) / 2 - box.height / 2],
      duration: moveDuration(coordinates, map.getZoom()),
    });
  };

  const openPinCard = (
    cardId: string,
    coordinates: [number, number],
    cardIds: string[] | null = null,
  ) => {
    const map = mapLibreMap.current;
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
      padding: measureControlPadding(mapContainer.current),
    })
      .setLngLat(coordinates)
      .setDOMContent(element);
    let personMovedMap = false;
    const keepPersonsView = ({
      originalEvent,
    }: {
      originalEvent?: unknown;
    }) => {
      personMovedMap ||= Boolean(originalEvent);
    };
    map.on('movestart', keepPersonsView);
    // The card draws after the popup opens: place it again once it has a size.
    const resized = new ResizeObserver(() => {
      popup.setLngLat(coordinates);
      if (hoverCardRef.current || personMovedMap) return;
      if (element.childElementCount > 0) {
        panClearOfCard(coordinates, popup.getElement());
      }
    });
    resized.observe(element);
    popup.on('close', () => {
      resized.disconnect();
      map.off('movestart', keepPersonsView);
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

  const recenter = () => {
    const frame = lastFrameRef.current;
    if (!frame) return;

    cardRestoreRef.current = null;
    restoringOriginRef.current = null;
    forgetCamera();
    fitFrame(frame.bounds, frame.options, true);
  };

  const [mapError, setMapError] = useState<string | null>(null);
  const [isMapLoaded, setIsMapLoaded] = useState(false);
  const [mapAttempt, setMapAttempt] = useState(0);
  const autoRetries = useRef(0);
  const retryMap = useCallback(() => {
    setMapError(null);
    setMapAttempt((attempt) => attempt + 1);
  }, []);
  useEffect(() => {
    if (!isV2 || !mapError || autoRetries.current >= MAP_RETRY_LIMIT) return;
    const timer = window.setTimeout(
      () => {
        autoRetries.current += 1;
        retryMap();
      },
      MAP_RETRY_MS * (autoRetries.current + 1),
    );
    return () => window.clearTimeout(timer);
  }, [isV2, mapError, retryMap]);
  // The outline the view last moved to: until the current one, a veil.
  const [fittedArea, setFittedArea] = useState<ServiceAreaGeoJSON | null>(null);
  const isAreaVeilShown =
    awaitSearchArea || Boolean(searchArea && fittedArea !== searchArea);
  const isVeilShown =
    isAreaVeilShown || isHidden || isRefreshing || !isMapLoaded;

  const locationBubble = useLocationBubble(
    mapLibreMap,
    isMapLoaded,
    pinCardRef,
    onAddLocation,
  );

  useEffect(() => {
    const map = mapLibreMap.current;
    if (!map || !isMapLoaded) return;
    const tapThrough = (event: Event) => {
      const { x, y } = (event as CustomEvent<{ x: number; y: number }>).detail;
      const box = map.getCanvas().getBoundingClientRect();
      const point = new Point(x - box.left, y - box.top);
      if (!pointAt(map, point)) return;
      event.preventDefault();
      map.fire('click', { point, lngLat: map.unproject(point) });
    };
    document.addEventListener(MAP_TAP_THROUGH_EVENT, tapThrough);
    return () =>
      document.removeEventListener(MAP_TAP_THROUGH_EVENT, tapThrough);
  }, [isMapLoaded]);

  // Declared before the markers' effect, which reads it in the same commit.
  useEffect(() => {
    hasSearchAreaRef.current = Boolean(framedArea);
  }, [framedArea]);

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

  useEffect(() => {
    if (!isV2 || !isMapLoaded) return;
    const credits = mapContainer.current?.querySelector(
      '.maplibregl-ctrl-attrib',
    );
    if (!credits) return;
    const timer = window.setTimeout(() => {
      credits.classList.remove('maplibregl-compact-show');
      credits.removeAttribute('open');
    }, ATTRIBUTION_OPEN_MS);
    const keepOpen = () => window.clearTimeout(timer);
    credits.addEventListener('pointerdown', keepOpen, { once: true });
    credits.addEventListener('keydown', keepOpen, { once: true });
    return () => {
      window.clearTimeout(timer);
      credits.removeEventListener('pointerdown', keepOpen);
      credits.removeEventListener('keydown', keepOpen);
    };
  }, [isV2, isMapLoaded]);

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
    let styleRetryTimer: ReturnType<typeof setTimeout> | undefined;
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

      let styleRetries = 0;
      mapLibreMap.current.on('error', (e: any) => {
        log.error({ err: e.error ?? e }, 'MapLibre error');
        if (e.error?.url === MAPLIBRE_STYLE_URL) {
          if (styleRetries === STYLE_RETRY_LIMIT) {
            setMapError('Failed to load map');
            return;
          }
          styleRetries += 1;
          styleRetryTimer = setTimeout(
            () => map.setStyle(MAPLIBRE_STYLE_URL, { diff: false }),
            STYLE_RETRY_MS * styleRetries,
          );
        }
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
      movedWhileOpenRef.current = true;
    };
    for (const type of INTERACTION_EVENTS) {
      container?.addEventListener(type, markInteraction, { passive: true });
    }

    return () => {
      for (const type of INTERACTION_EVENTS) {
        container?.removeEventListener(type, markInteraction);
      }
      // Remove and clear ref so other effects don't act on a torn-down map
      clearTimeout(styleRetryTimer);
      mapLibreMap.current?.remove();
      mapLibreMap.current = null;
      lastFitKeyRef.current = null;
      lastMarkersKeyRef.current = null;
      framedKeyRef.current = null;
      lastFrameRef.current = null;
      userInteractedRef.current = false;
      setIsMapLoaded(false);
    };
  }, [center, zoom, mapAttempt]);

  const listsNames = (point: MarkerDef) => {
    const names = point.label?.trim().split('\n') ?? [];
    return names.length > 1 && point.labelCardIds?.length === names.length;
  };

  const goToResult = (id: string, showList = true) => {
    flushSync(() => setOpenCardId(id));
    if (isGated && showList) flushSync(() => setResultsView('list'));
    if (document.getElementById(id))
      scrollToResult(id, setPickedCardId, isGated ? Infinity : undefined);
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
    const map = mapLibreMap.current;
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
          else goToResult(id);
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
    goToResult(cardId, showList);
  };

  // Only a device that frames the view reruns the fit when it arrives.
  const fittedUsersLocation = disableUserLocation ? null : usersLocation;

  useEffect(() => {
    if (!mapLibreMap.current) return;
    const bounds = new LngLatBounds();

    _markers.current?.forEach((m) => m.remove());

    _markers.current = markers.map((m) => {
      const marker = new Marker({
        element: points ? createPointFocusTarget() : createResultDot(),
      });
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
          if (m.coordinates && !hasPinCardRef.current) {
            showPinLabel(m, m.coordinates);
          }
        });
        markerElement.addEventListener('mouseleave', () => {
          if (!hasPinCardRef.current) hidePinLabel();
        });
        markerElement.addEventListener('click', (event) => {
          // The map's own click would close the card this opens.
          if (hasPinCardRef.current) event.stopPropagation();
          openPin(m, m.coordinates);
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

    if (!isGated && hasSearchAreaRef.current) return;
    if (isGated) {
      const isWaiting = !frameReady && !(isWaitOver && !framedKeyRef.current);
      const isFitted =
        framedKeyRef.current === frameKey &&
        framedOutlineRef.current === framedOutline;
      const container = mapContainer.current;
      if (isWaiting || isFitted || !container?.clientWidth) return;
    } else if (isSameSet || keepsUserView) return;

    const fittedCount =
      _markers.current.length +
      (points?.length ?? 0) +
      (hasSearchLocation ? 1 : 0) +
      (hasFittedUser ? 1 : 0);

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

    const person = isValidCoordinate(framePerson)
      ? (framePerson as [number, number])
      : null;
    if (framed && person) fitTarget.extend(person);
    if (points && hasSearchLocation) fitTarget.extend(searchLocation!);
    if (points && hasFittedUser) fitTarget.extend(fittedUsersLocation!);

    const outline =
      isGated && framedOutline
        ? normalizeServiceArea(structuredClone(framedOutline))
        : null;
    const areaExtent = outline ? getBoundsFromServiceArea(outline) : null;
    const topExtent = framePoints
      ? getPersonExtent(
          person,
          framePoints.filter(isValidCoordinate),
          areaExtent,
        )
      : null;
    const target = topExtent
      ? new LngLatBounds(topExtent[0], topExtent[1])
      : fitTarget;
    if (target.isEmpty()) {
      if (isGated) setFramed(true);
      return;
    }

    const mayFrameStreet = isV2 || fittedCount <= 2;
    if (fittedCount > 0 && mayFrameStreet) {
      fitFrame(target, { padding: framePadding(), maxZoom: 15 });
    } else if (fittedCount > 0 || areaExtent) {
      // Add maximum zoom constraint for multiple locations
      fitFrame(target, { padding: framePadding(), maxZoom: 13 });
    } else {
      // Add maximum zoom constraint for fallback
      fitFrame(target, { padding: 0, zoom, maxZoom: 12 });
    }
    framedOutlineRef.current = framedOutline;
    if (!frameReady) framedKeyRef.current = null;
  }, [
    markers,
    points,
    searchLocation,
    fittedUsersLocation,
    awaitSearchArea,
    zoom,
    fitCentral,
    frameKey,
    frameReady,
    framePoints,
    framePerson,
    framedOutline,
    isWaitOver,
    sizeTick,
  ]);

  useEffect(() => {
    const map: maplibregl.Map | null = mapLibreMap.current;
    if (!map || !isGated) return;

    const onResize = () => setSizeTick((tick) => tick + 1);
    map.on('resize', onResize);
    return () => {
      map.off('resize', onResize);
    };
  }, [center, zoom, isGated]);

  useEffect(() => {
    const map: maplibregl.Map | null = mapLibreMap.current;
    if (!map || !isMapLoaded) return;

    const check = () =>
      queueMicrotask(() => {
        const frame = lastFrameRef.current;
        if (!frame || !map.style) return;

        const camera = map.cameraForBounds(frame.bounds, frame.options);
        const isRestoring = Boolean(restoringOriginRef.current);
        const isCardMove = Boolean(cardRestoreRef.current) && !isRestoring;
        if (!camera?.center || camera.zoom === undefined) return;

        const home = map.project(camera.center);
        const here = map.project(map.getCenter());
        const isMoved =
          Math.abs(map.getZoom() - camera.zoom) > OFF_FRAME_ZOOM ||
          Math.hypot(home.x - here.x, home.y - here.y) > OFF_FRAME_PX;
        setOffFrame(
          (userInteractedRef.current || isCardMove) && !isRestoring && isMoved,
        );
      });
    map.on('moveend', check);
    map.on('resize', check);
    return () => {
      map.off('moveend', check);
      map.off('resize', check);
    };
  }, [isMapLoaded]);

  // Their own markers, so the device's position, which arrives on its own
  // time, adds its dot without redrawing or refitting the results.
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

      const marker = createLocationMarker(kind)
        .setLngLat(coordinates)
        .addTo(map);
      applyMarkerSemantics(marker.getElement(), false);
      return [marker];
    });

    return () => added.forEach((marker) => marker.remove());
  }, [searchLocation, usersLocation, center, zoom]);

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
    if (!map || !isMapLoaded || !points || (isGated && !isFramed)) return;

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
  }, [hoveredCardId, points, isMapLoaded, isFramed]);

  const openCardPoint = openCardId
    ? findLinkedPoint(points ?? [], openCardId)
    : undefined;
  const tappedPlace = pinCardOnHover ? undefined : pinCard?.coordinates;
  const selectedPlace = tappedPlace ?? openCardPoint?.coordinates;
  const selectedPlaceKey =
    isV2 && selectedPlace && isValidCoordinate(selectedPlace)
      ? toPlaceKey(selectedPlace)
      : null;

  useEffect(() => {
    const map: maplibregl.Map | null = mapLibreMap.current;
    const container = mapContainer.current;
    if (!map || !isMapLoaded || !points || !selectedPlaceKey) return;
    if (isGated && !isFramed) return;

    setSelectedPlace(map, selectedPlaceKey);
    const publishPixel = () => {
      const { x, y } = map.project(selectedPlace as [number, number]);
      container?.setAttribute(
        'data-selected-pixel',
        `${Math.round(x)},${Math.round(y)}`,
      );
    };
    publishPixel();
    map.on('move', publishPixel);

    return () => {
      map.off('move', publishPixel);
      container?.removeAttribute('data-selected-pixel');
      setSelectedPlace(map, null);
    };
  }, [selectedPlaceKey, points, isMapLoaded, isFramed]);

  useEffect(() => {
    const map: maplibregl.Map | null = mapLibreMap.current;
    if (!isV2 || !map || !isMapLoaded || (isGated && !isFramed)) return;
    const point = openCardId
      ? findLinkedPoint(points ?? [], openCardId)
      : undefined;

    if (point && isValidCoordinate(point.coordinates)) {
      if (hasPinCardRef.current && pinCardRef.current?.isOpen()) return;
      if (shownCardIdRef.current === openCardId) return;
      shownCardIdRef.current = openCardId;
      restoringOriginRef.current = null;
      if (!cardRestoreRef.current) {
        movedWhileOpenRef.current = false;
        cardRestoreRef.current = {
          center: map.getCenter(),
          zoom: map.getZoom(),
        };
      }
      const target = point.coordinates as [number, number];
      const shown = new LngLatBounds(target, target);
      for (const place of [searchLocation, usersLocation, framePerson]) {
        if (isValidCoordinate(place)) shown.extend(place as [number, number]);
      }
      const outline = searchAreaKind === 'region' ? searchArea : undefined;
      const normalized =
        outline && normalizeServiceArea(structuredClone(outline));
      const extent = normalized && getBoundsFromServiceArea(normalized);
      if (extent) shown.extend(extent);
      const camera = map.cameraForBounds(shown, {
        padding: framePadding(),
        maxZoom: CARD_FRAME_MAX_ZOOM,
      });
      if (camera?.center) {
        map.easeTo({
          center: camera.center,
          zoom: camera.zoom ?? map.getZoom(),
          duration: moveDuration(camera.center, camera.zoom),
        });
      }
      return;
    }

    shownCardIdRef.current = null;
    const origin = cardRestoreRef.current;
    if (!origin) return;
    if (movedWhileOpenRef.current) {
      cardRestoreRef.current = null;
      return;
    }
    restoringOriginRef.current = origin;
    const finish = (event: { restoring?: unknown }) => {
      if (event.restoring !== origin) return;
      map.off('moveend', finish);
      if (restoringOriginRef.current !== origin) return;
      restoringOriginRef.current = null;
      cardRestoreRef.current = null;
    };
    map.on('moveend', finish);
    map.easeTo(
      {
        center: origin.center,
        zoom: origin.zoom,
        duration: moveDuration(origin.center, origin.zoom),
      },
      { restoring: origin },
    );
  }, [openCardId, points, isMapLoaded, isFramed]);

  useEffect(() => {
    const map: maplibregl.Map | null = mapLibreMap.current;
    const container = mapContainer.current;
    if (!map || !container || !isMapLoaded) return;

    const settle = () => {
      const isReady = !isHidden && map.loaded() && !map.isMoving();
      if (isReady) container.setAttribute('data-map-ready', 'true');
      else container.removeAttribute('data-map-ready');
    };
    const unsettle = () => container.removeAttribute('data-map-ready');
    settle();
    map.on('idle', settle);
    map.on('movestart', unsettle);
    return () => {
      map.off('idle', settle);
      map.off('movestart', unsettle);
      container.removeAttribute('data-map-ready');
    };
  }, [isMapLoaded, isHidden, markers]);

  useEffect(() => {
    const map: maplibregl.Map | null = mapLibreMap.current;
    const container = mapContainer.current;
    if (!map || !container || !isMapLoaded) return;

    const publish = () => {
      const { lng, lat } = map.getCenter();
      const bounds = map.getBounds();
      container.setAttribute(
        'data-map-bounds',
        [
          bounds.getWest(),
          bounds.getSouth(),
          bounds.getEast(),
          bounds.getNorth(),
        ].join(),
      );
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
        if (point) openPin(point, coordinates);
      },
      (placeKey, coordinates) => {
        if (hasPinCardRef.current) return;
        const point = placeKey
          ? pointsByPlaceRef.current.get(placeKey)
          : undefined;
        if (point && coordinates) showPinLabel(point, coordinates);
        else hidePinLabel();
      },
    );
  }, [center, zoom]);

  const canFitArea = isMapLoaded;
  useEffect(() => {
    if (isGated || !mapLibreMap.current || !canFitArea || !framedArea) return;

    const area =
      (searchReach && normalizeServiceArea(structuredClone(searchReach))) ||
      normalizeServiceArea(structuredClone(framedArea));
    const bounds = area && getBoundsFromServiceArea(area);
    if (bounds) {
      fitFrame(new LngLatBounds(bounds[0], bounds[1]), {
        padding: isV2 ? framePadding() : 40,
      });
    } else {
      setFramed(true);
    }
  }, [framedArea, searchReach, center, zoom, canFitArea]);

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
    const areaColor = isRadius ? searchRadiusColor(isV2) : SEARCH_AREA_COLOR;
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
        data: {
          type: 'Feature',
          geometry: normalized as any,
          properties: {},
        },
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
          fitFrame(new LngLatBounds(b[0], b[1]), {
            padding: isV2 ? framePadding() : 40,
          });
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
  const zoomBy = (direction: 1 | -1, originalEvent: React.MouseEvent) => {
    const map = mapLibreMap.current;
    if (!map) return;

    userInteractedRef.current = true;
    if (direction > 0) map.zoomIn({}, { originalEvent });
    else map.zoomOut({}, { originalEvent });
  };

  return (
    <div className="relative size-full">
      {mapError ? (
        <MapErrorFallback
          error={mapError}
          onRetry={isV2 ? retryMap : undefined}
          retryLabel={t('v2_guide_retry', 'Try again')}
        />
      ) : (
        <>
          <div
            ref={mapContainer}
            data-testid="search-map"
            className={cn(
              'size-full',
              isV2 && '[&_.maplibregl-ctrl-attrib]:text-[10px]',
            )}
            style={{ visibility: isHidden ? 'hidden' : undefined }}
          ></div>
          {/* Hides the one move to a searched area, so it isn't a surprise. It
              fades in late, so an outline from the cache never flashes it. */}
          <div
            data-testid="map-area-loading"
            data-shown={isVeilShown}
            aria-hidden={!isVeilShown}
            className={cn(
              'pointer-events-none absolute inset-0 flex items-center justify-center rounded-[inherit] bg-black/45 transition-opacity duration-200 print:hidden',
              isVeilShown
                ? 'opacity-100 delay-150 starting:opacity-0'
                : 'opacity-0',
            )}
          >
            <span
              role="status"
              className="flex flex-col items-center gap-3 text-lg font-medium text-white drop-shadow"
            >
              <Loader2 aria-hidden className="size-10 animate-spin" />
              {isVeilShown &&
                (isAreaVeilShown
                  ? t('map.loading_area', { defaultValue: 'Loading area…' })
                  : t('map.loading_results', {
                      defaultValue: 'Updating map…',
                    }))}
            </span>
          </div>
          <div
            role="group"
            aria-label={t('map.controls_label', { defaultValue: 'Map zoom' })}
            data-testid="map-zoom-controls"
            data-map-control=""
            className="map-zoom bg-card/95 text-card-foreground absolute top-2 right-2 flex flex-col overflow-hidden rounded-md border shadow-sm print:hidden"
          >
            <button
              type="button"
              onClick={(event) => zoomBy(1, event)}
              aria-label={t('map.zoom_in', { defaultValue: 'Zoom in' })}
              title={t('map.zoom_in', { defaultValue: 'Zoom in' })}
              className={ZOOM_BUTTON}
            >
              <Plus aria-hidden className="size-4" />
            </button>
            <button
              type="button"
              onClick={(event) => zoomBy(-1, event)}
              aria-label={t('map.zoom_out', { defaultValue: 'Zoom out' })}
              title={t('map.zoom_out', { defaultValue: 'Zoom out' })}
              className={cn(ZOOM_BUTTON, 'border-t')}
            >
              <Minus aria-hidden className="size-4" />
            </button>
            {isGated && isOffFrame && (
              <button
                type="button"
                onClick={recenter}
                data-testid="map-recenter"
                aria-label={t('map.recenter', {
                  defaultValue: 'Recenter map',
                })}
                title={t('map.recenter', { defaultValue: 'Recenter map' })}
                className={cn(ZOOM_BUTTON, 'border-t')}
              >
                <LocateFixed aria-hidden className="size-4" />
              </button>
            )}
          </div>
          {locationBubble}
          {pinCard &&
            renderPinCard &&
            createPortal(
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
                {renderPinCard(pinCard.cardIds[pinCard.index], leaveMap)}
              </>,
              pinCard.element,
            )}
        </>
      )}
    </div>
  );
}
