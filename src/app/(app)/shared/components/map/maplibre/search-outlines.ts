import type { Map as MapLibreMap } from 'maplibre-gl';

import { createLogger } from '@/lib/logger';

import {
  SEARCH_AREA_COLOR,
  SEARCH_AREA_FILL_OPACITY,
  SEARCH_RADIUS_COLOR,
  SEARCH_RADIUS_FILL_OPACITY,
  SEARCH_RADIUS_LINE_OPACITY,
  SEARCH_REACH_COLOR,
  SEARCH_REACH_DASH,
  SEARCH_REACH_FILL_OPACITY,
  ServiceAreaGeoJSON,
  normalizeServiceArea,
} from '../map-shared';
import { getLowestPointsLayerId } from './points-layer';

const log = createLogger('maplibre');

const SEARCH_AREA_SOURCE_ID = 'search-area';
const SEARCH_AREA_FILL_ID = 'search-area-fill';
const SEARCH_AREA_OUTLINE_ID = 'search-area-outline';
const SEARCH_REACH_SOURCE_ID = 'search-reach';
const SEARCH_REACH_FILL_ID = 'search-reach-fill';
const SEARCH_REACH_OUTLINE_ID = 'search-reach-outline';
const SERVICE_AREA_SOURCE_ID = 'service-area';
const SERVICE_AREA_FILL_ID = 'service-area-fill';
const SERVICE_AREA_OUTLINE_ID = 'service-area-outline';
const SERVICE_AREA_COLOR = '#2563eb';

const removeAll = (map: MapLibreMap, layers: string[], sources: string[]) => {
  try {
    for (const layer of layers) {
      if (map.getLayer(layer)) map.removeLayer(layer);
    }
    for (const source of sources) {
      if (map.getSource(source)) map.removeSource(source);
    }
  } catch {
    // The map may already be gone.
  }
};

export function removeSearchOutlines(
  map: MapLibreMap,
  container: HTMLElement | null,
) {
  container?.removeAttribute('data-search-area');
  container?.removeAttribute('data-search-radius');
  container?.removeAttribute('data-search-reach');
  removeAll(
    map,
    [
      SEARCH_AREA_FILL_ID,
      SEARCH_AREA_OUTLINE_ID,
      SEARCH_REACH_FILL_ID,
      SEARCH_REACH_OUTLINE_ID,
    ],
    [SEARCH_AREA_SOURCE_ID, SEARCH_REACH_SOURCE_ID],
  );
}

export function drawSearchOutlines(
  map: MapLibreMap,
  container: HTMLElement | null,
  area: ServiceAreaGeoJSON,
  searchReach: ServiceAreaGeoJSON | undefined,
  kind: 'region' | 'radius',
) {
  const normalized = normalizeServiceArea(structuredClone(area));
  if (!normalized) return;
  const reach = searchReach
    ? normalizeServiceArea(structuredClone(searchReach))
    : null;
  const isRadius = kind === 'radius';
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
    container?.setAttribute(
      isRadius ? 'data-search-radius' : 'data-search-area',
      'shown',
    );
    if (reach) {
      container?.setAttribute('data-search-reach', 'shown');
    }
  } catch (err) {
    log.warn({ err }, 'Failed to draw the search area');
  }
}

export function removeServiceArea(map: MapLibreMap) {
  removeAll(
    map,
    [SERVICE_AREA_FILL_ID, SERVICE_AREA_OUTLINE_ID],
    [SERVICE_AREA_SOURCE_ID],
  );
}

export function drawServiceArea(
  map: MapLibreMap,
  geometry: NonNullable<ReturnType<typeof normalizeServiceArea>>,
) {
  map.addSource(SERVICE_AREA_SOURCE_ID, {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', geometry: geometry as any, properties: {} },
      ],
    },
  });
  map.addLayer({
    id: SERVICE_AREA_FILL_ID,
    type: 'fill',
    source: SERVICE_AREA_SOURCE_ID,
    paint: { 'fill-color': SERVICE_AREA_COLOR, 'fill-opacity': 0.25 },
  });
  map.addLayer({
    id: SERVICE_AREA_OUTLINE_ID,
    type: 'line',
    source: SERVICE_AREA_SOURCE_ID,
    paint: { 'line-color': SERVICE_AREA_COLOR, 'line-width': 2 },
  });
}
