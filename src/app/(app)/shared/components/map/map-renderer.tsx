'use client';

import { useAtomValue } from 'jotai';
import dynamic from 'next/dynamic';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { userCoordinatesAtom } from '@/app/(app)/shared/store/search';

const renderers = {
  mapbox: dynamic(() => import('./mapbox/map').then((mod) => mod.Map)),
  maplibre: dynamic(() => import('./maplibre/map').then((mod) => mod.Map)),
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
  markers?: MarkerDef[]; // made optional; component will default to []
  serviceArea?: ServiceAreaGeoJSON;
  usersLocation?: [number, number];
  disableUserLocation?: boolean;
  center?: [number, number];
  zoom?: number;
  /** Small circles for what `markers` leaves out. Only the maplibre adapter, the one in use, draws them. */
  points?: MarkerDef[];
  /** Outline of the searched area; the user's pin is hidden with it. */
  searchArea?: ServiceAreaGeoJSON;
  /** The searched area grown by the radius, drawn lighter under it. */
  searchReach?: ServiceAreaGeoJSON;
  /** An area search: no user pin, even before its outline has loaded. */
  hideUserLocation?: boolean;
  userPoint?: number[] | null;
  fitCentral?: boolean;
  frameKey?: string;
  frameReady?: boolean;
  framePoints?: [number, number][];
  renderPinCard?: (cardId: string, onLeave: () => void) => React.ReactNode;
};

const NO_LOCATION: [number, number][] = [];

const MapRenderer = (props: MapRendererProps) => {
  const appConfig = useAppConfig();
  const adapterName = 'maplibre';
  const Map = renderers[adapterName];
  const userCoords = useAtomValue(userCoordinatesAtom);

  if (!Map) {
    return (
      <div
        id="map-container"
        className="flex h-full w-full items-center justify-center"
      >
        <div className="rounded-md bg-white p-6 shadow-md">
          <h3 className="mb-2 text-lg font-medium text-red-600">
            Map Adapter Error
          </h3>
          <p className="text-gray-600">
            The requested map adapter &apos;{adapterName}&apos; is not
            available.
          </p>
        </div>
      </div>
    );
  }

  const markers = props.markers ?? [];
  return (
    <div id="map-container" className="h-full w-full">
      <div className="relative h-full w-full">
        <Map
          center={appConfig.search.map.center}
          zoom={appConfig.search.map.zoom}
          markers={markers}
          serviceArea={props.serviceArea}
          // An area search shows the area, not the point it was picked from.
          usersLocation={
            props.searchArea || props.hideUserLocation
              ? NO_LOCATION
              : (props.userPoint ?? userCoords)
          }
          disableUserLocation={props.disableUserLocation}
          points={props.points}
          searchArea={props.searchArea}
          searchReach={props.searchReach}
          fitCentral={props.fitCentral}
          frameKey={props.frameKey}
          frameReady={props.frameReady}
          framePoints={props.framePoints}
          renderPinCard={props.renderPinCard}
        />
      </div>
    </div>
  );
};

export { MapRenderer };
