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
};

const MapRenderer = (props: MapRendererProps) => {
  const appConfig = useAppConfig();
  const adapterName = 'maplibre';
  const Map = renderers[adapterName];
  const dialogCoords = useAtomValue(userCoordinatesAtom);
  const usersLocation =
    props.usersLocation !== undefined
      ? props.usersLocation
      : dialogCoords.length === 2
        ? (dialogCoords as [number, number])
        : null;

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
          usersLocation={usersLocation}
          disableUserLocation={props.disableUserLocation}
          searchLocation={props.searchLocation}
          awaitSearchArea={props.awaitSearchArea}
          points={props.points}
          searchArea={props.searchArea}
          searchAreaKind={props.searchAreaKind}
          searchReach={props.searchReach}
          fitCentral={props.fitCentral}
          isV2={props.isV2}
          frameKey={props.frameKey}
          frameReady={props.frameReady}
          framePoints={props.framePoints}
          renderPinCard={props.renderPinCard}
          framePerson={props.framePerson}
          onAddLocation={props.onAddLocation}
        />
      </div>
    </div>
  );
};

export { MapRenderer };
