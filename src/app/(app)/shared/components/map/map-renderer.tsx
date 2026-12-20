'use client';

import { useAtomValue } from 'jotai';
import dynamic from 'next/dynamic';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { userCoordinatesAtom } from '@/app/(app)/shared/store/search';

/** v1 and v2 search each have their own map, so a change to one can't reach the other. */
const renderers = {
  mapbox: dynamic(() => import('./mapbox/map').then((mod) => mod.Map)),
  maplibre: dynamic(() => import('./maplibre/map').then((mod) => mod.Map)),
  maplibreV1: dynamic(() => import('./maplibre-v1/map').then((mod) => mod.Map)),
};

export interface MarkerDef {
  id: string;
  coordinates?: [number, number];
  popup?: any;
  popupData?: any;
  label?: string;
}

export interface ServiceAreaGeoJSON {
  type: 'Polygon' | 'MultiPolygon';
  coordinates: any; // Keep broad; underlying map lib validates
}

type MapRendererProps = {
  onAddLocation?: (coordinates: [number, number]) => void;
  markers?: MarkerDef[]; // made optional; component will default to []
  serviceArea?: ServiceAreaGeoJSON;
  /** The visitor's device, green. Omitted: the one the search dialog read. */
  usersLocation?: [number, number] | null;
  /** Leave the device out of the fit. */
  disableUserLocation?: boolean;
  /** The point searched from, yellow: shown and fitted. */
  searchLocation?: [number, number] | null;
  center?: [number, number];
  zoom?: number;
  /** Small circles for what `markers` leaves out. Only the maplibre adapter, the one in use, draws them. */
  points?: MarkerDef[];
  /** Outline of the searched area. */
  searchArea?: ServiceAreaGeoJSON;
  /** A Region's outline (blue) or a point search's radius circle (yellow). */
  searchAreaKind?: 'region' | 'radius';
  /** The searched area grown by the radius, drawn lighter under it. */
  searchReach?: ServiceAreaGeoJSON;
  /** An area search whose outline is still loading: the view waits for it. */
  awaitSearchArea?: boolean;
  /** Where the person searches from: with `framePoints`, the view is framed around it. */
  framePerson?: number[] | null;
  fitCentral?: boolean;
  isV2?: boolean;
  frameKey?: string;
  frameReady?: boolean;
  framePoints?: [number, number][];
  renderPinCard?: (cardId: string, onLeave: () => void) => React.ReactNode;
  pinCardOnHover?: boolean;
};

const MapRenderer = (props: MapRendererProps) => {
  const appConfig = useAppConfig();
  const v2 = appConfig.featureFlags.enableV2Api;
  const dialogCoords = useAtomValue(userCoordinatesAtom);
  const usersLocation =
    props.usersLocation !== undefined
      ? props.usersLocation
      : dialogCoords.length === 2
        ? (dialogCoords as [number, number])
        : null;

  const shared = {
    center: appConfig.search.map.center,
    zoom: appConfig.search.map.zoom,
    markers: props.markers ?? [],
    serviceArea: props.serviceArea,
    usersLocation,
    disableUserLocation: props.disableUserLocation,
    searchLocation: props.searchLocation,
    awaitSearchArea: props.awaitSearchArea,
    points: props.points,
    searchArea: props.searchArea,
    searchAreaKind: props.searchAreaKind,
    searchReach: props.searchReach,
  };

  return (
    <div id="map-container" className="h-full w-full">
      <div className="relative h-full w-full">
        {v2 ? (
          <renderers.maplibre
            {...shared}
            fitCentral={props.fitCentral}
            isV2={props.isV2}
            frameKey={props.frameKey}
            frameReady={props.frameReady}
            framePoints={props.framePoints}
            renderPinCard={props.renderPinCard}
            pinCardOnHover={props.pinCardOnHover}
            framePerson={props.framePerson}
            onAddLocation={props.onAddLocation}
          />
        ) : (
          <renderers.maplibreV1 {...shared} />
        )}
      </div>
    </div>
  );
};

export { MapRenderer };
