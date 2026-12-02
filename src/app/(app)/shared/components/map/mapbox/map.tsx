'use client';

import {
  LngLatBounds,
  LngLatLike,
  Map as MapboxMap,
  Marker,
  Popup,
} from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { useEffect, useRef, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  MAPBOX_API_KEY,
  MAPBOX_STYLE_URL,
} from '@/app/(app)/shared/lib/constants';
import { createLogger } from '@/lib/logger';
import { isValidCoordinate } from '@/utils/isValidCoordinate';

import { MapErrorFallback } from '../map-error-fallback';
import {
  MarkerDef,
  ServiceAreaGeoJSON,
  getBoundsFromServiceArea,
  normalizeServiceArea,
} from '../map-shared';

const log = createLogger('mapbox');

type MapProps = {
  center?: [number, number];
  zoom?: number;
  markers: MarkerDef[];
  usersLocation: any[];
  disableUserLocation?: boolean;
  serviceArea?: ServiceAreaGeoJSON;
};

export function Map({
  center,
  zoom,
  markers,
  usersLocation,
  disableUserLocation,
  serviceArea,
}: MapProps) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapboxMap = useRef<MapboxMap | null>(null);
  const _markers = useRef<Marker[]>([]);
  const [mapError, setMapError] = useState<string | null>(null);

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
      mapboxMap.current = new MapboxMap({
        container: mapContainer.current || '',
        style: MAPBOX_STYLE_URL,
        zoom: zoom ?? 7,
        center: center ?? undefined,
        accessToken: MAPBOX_API_KEY,
        trackResize: true,
      });

      mapboxMap.current.on('error', (e) => {
        log.error({ err: e.error ?? e }, 'Mapbox error');
        if (e.error?.message?.includes('WebGL')) {
          setMapError('WebGL is not supported on this device');
        }
      });
    } catch (error) {
      log.error({ err: error }, 'Failed to initialize Mapbox map');
      setMapError(
        error.message?.includes('WebGL')
          ? 'WebGL is not supported on this device'
          : 'Failed to load map',
      );
    }

    return () => {
      mapboxMap.current?.remove();
      mapboxMap.current = null; // prevent later effects from touching a removed map
    };
  }, [center, zoom]);

  useEffect(() => {
    if (!mapboxMap.current) return;
    const bounds = new LngLatBounds();

    _markers.current?.forEach((m) => m.remove());

    _markers.current = markers.map((m) => {
      const marker = new Marker().setPopup(
        m.popup
          ? new Popup().setHTML(renderToStaticMarkup(m.popup))
          : undefined,
      );

      const hasValidCoordinates = isValidCoordinate(m.coordinates);

      if (hasValidCoordinates) {
        marker.setLngLat(m.coordinates as [number, number]);
        if (mapboxMap.current) {
          marker.addTo(mapboxMap.current);
        }
        bounds.extend(m.coordinates as [number, number]);
      }

      const markerElement = marker.getElement();
      markerElement.classList.add('custom-marker');
      if (m.popup) {
        markerElement.style.cursor = 'pointer';
        markerElement.addEventListener('click', () => {
          setTimeout(() => {
            const listElement = document.getElementById(m.cardId ?? m.id);
            listElement?.scrollIntoView();
          });
        });
      }
      applyMarkerSemantics(markerElement, !!m.popup);

      return marker;
    });

    // Add users location as a map pin
    if (
      usersLocation?.length > 0 &&
      !isNaN(usersLocation[0]) &&
      !isNaN(usersLocation[1])
    ) {
      const marker = new Marker();

      marker.setLngLat(usersLocation as LngLatLike);

      const markerElement = marker.getElement();
      markerElement.classList.add('users-location-marker');
      applyMarkerSemantics(markerElement, false);
      marker.addTo(mapboxMap.current);

      _markers.current.push(marker);

      if (!disableUserLocation) {
        bounds.extend(usersLocation as LngLatLike);
      }
    }

    if (!bounds.isEmpty()) {
      if (_markers.current.length > 0 && _markers.current.length <= 2) {
        mapboxMap.current.fitBounds(bounds, {
          padding: 50,
          animate: false,
          zoom: 15, // Zoom level for single or two markers
        });
      } else if (_markers.current.length > 0) {
        mapboxMap.current.fitBounds(bounds, {
          padding: 50,
          animate: false,
          maxZoom: 13, // Add maximum zoom constraint for multiple locations
        });
      } else {
        mapboxMap.current.fitBounds(bounds, {
          zoom: zoom,
          animate: false,
          maxZoom: 12, // Add maximum zoom constraint for fallback
        });
      }
    }
  }, [markers, usersLocation, disableUserLocation, zoom]);

  // --- Service Area (Polygon) rendering when no valid markers ---
  useEffect(() => {
    if (!mapboxMap.current) return;
    const map = mapboxMap.current as any;
    const hasMarkers =
      Array.isArray(markers) &&
      markers.some((m) => isValidCoordinate(m.coordinates));
    let cancelled = false;

    const safeHasLayer = (id: string) => {
      try {
        return !!map?.style && !!map.getLayer(id);
      } catch {
        return false;
      }
    };

    const cleanup = () => {
      if (!map || !map.style) return;
      try {
        if (safeHasLayer('service-area-fill'))
          map.removeLayer('service-area-fill');
        if (safeHasLayer('service-area-outline'))
          map.removeLayer('service-area-outline');
        if (map.getSource && map.getSource('service-area'))
          map.removeSource('service-area');
      } catch {
        // ignore errors during teardown
      }
    };

    if (hasMarkers || !serviceArea) {
      cleanup();
      return;
    }

    const normalized = normalizeServiceArea(
      JSON.parse(JSON.stringify(serviceArea)),
    );
    if (!normalized) return;

    const sourceData = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: normalized, properties: {} }],
    } as any;

    const addLayer = () => {
      if (cancelled) return;
      if (!map || !map.style) return;
      cleanup();
      try {
        map.addSource('service-area', { type: 'geojson', data: sourceData });
        map.addLayer({
          id: 'service-area-fill',
          type: 'fill',
          source: 'service-area',
          paint: { 'fill-color': '#2563eb', 'fill-opacity': 0.25 },
        });
        map.addLayer({
          id: 'service-area-outline',
          type: 'line',
          source: 'service-area',
          paint: { 'line-color': '#2563eb', 'line-width': 2 },
        });
        const b = getBoundsFromServiceArea(normalized);
        if (b && !cancelled) map.fitBounds(b, { padding: 40, animate: false });
      } catch {
        // ignore if map was removed mid-operation
      }
    };

    const handleLoad = () => addLayer();

    if (map.isStyleLoaded && map.isStyleLoaded()) addLayer();
    else map.on('load', handleLoad);

    return () => {
      cancelled = true;
      try {
        map.off && map.off('load', handleLoad);
      } catch {}
      cleanup();
    };
  }, [serviceArea, markers]);

  return (
    <div className="h-full w-full">
      {mapError ? (
        <MapErrorFallback error={mapError} />
      ) : (
        <div ref={mapContainer} className="h-full w-full"></div>
      )}
    </div>
  );
}
