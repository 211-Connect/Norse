'use client';

import { type TFunction } from 'i18next';
import { useAtomValue } from 'jotai';
import { CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ErrorBoundary } from '@/app/(app)/features/error/components/error-boundary';
import { MapErrorFallback } from '@/app/(app)/shared/components/map/map-error-fallback';
import {
  type MarkerDef,
  toCirclePolygon,
} from '@/app/(app)/shared/components/map/map-shared';
import { MapRenderer } from '@/app/(app)/shared/components/map/map-renderer';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { HEADER_ID } from '@/app/(app)/shared/lib/constants';
import {
  Coords,
  cn,
  distanceBetweenCoordsInMiles,
} from '@/app/(app)/shared/lib/utils';
import { type ResultType } from '@/app/(app)/shared/store/results';
import { userCoordinatesAtom } from '@/app/(app)/shared/store/search';
import { isRegionId } from '@/types/areaSearch';
import { isValidCoordinate } from '@/utils/isValidCoordinate';

import { useSearchResults } from '../context/search-results-context';
import {
  type PinSite,
  type SearchPin,
  groupPinsBySite,
  omitPagePins,
} from '../utils/map-pins';
import { useGrantedDeviceLocation } from '../hooks/useGrantedDeviceLocation';
import { useRegionArea } from '../hooks/useRegionArea';
import { useSearchPins } from '../hooks/useSearchPins';
import { MapLegend } from './map-legend';
import { MapPopup, MapSitePopup } from './map-popup';

const NO_PINS: SearchPin[] = [];

/** About 100 m: a searched point this close to the device is the device. */
const SAME_PLACE_MILES = 0.062;

const toPin = (result: ResultType): SearchPin => ({
  id: result._id,
  resourceId: result.id,
  name: result.name,
  address: result.address,
  coordinates: result?.location?.coordinates as Coords | undefined,
});

/**
 * A site's marker. Its popup is built when it opens (`getPopup`) for circles,
 * which can be 10,000, and up front (`popup`) for the page's few pins.
 */
const toMarker = (
  site: PinSite,
  userCoords: number[] | null | undefined,
  t: TFunction,
  {
    listIds,
    isLazy = false,
  }: {
    /** Ids of the list's current page, which a shared address's popup marks. */
    listIds?: ReadonlySet<string>;
    isLazy?: boolean;
  } = {},
): MarkerDef => {
  const [first] = site;
  const { coordinates } = first;

  const buildPopup = () => {
    const distance =
      coordinates && userCoords?.length === 2
        ? distanceBetweenCoordsInMiles(userCoords as Coords, coordinates)
        : undefined;

    return site.length === 1 ? (
      <MapPopup
        distance={distance}
        id={first.resourceId ?? ''}
        name={first.name ?? ''}
        address={first.address} // TODO: Add Waiver
      />
    ) : (
      <MapSitePopup site={site} distance={distance} listIds={listIds} />
    );
  };

  return {
    id: first.id,
    coordinates,
    label:
      site.length === 1
        ? (first.name ?? undefined)
        : t('map_site_title', {
            count: site.length,
            defaultValue: '{{count}} resources at this location',
          }),
    ...(site.length > 1 && { count: site.length }),
    ...(isLazy ? { getPopup: buildPopup } : { popup: buildPopup() }),
  };
};

const PHONE_PINNED_HEIGHT = 104;

export function MapContainer({ phoneView = false }: { phoneView?: boolean }) {
  const appConfig = useAppConfig();
  const [headerHeight, setHeaderHeight] = useState(0);
  const mapRef = useRef<HTMLDivElement>(null);

  const { t, i18n } = useTranslation('page-search');
  const {
    results,
    totalResults,
    pinsQuery,
    region,
    regionMiles,
    coordinates: searchCoordinates,
    pointMiles = 0,
  } = useSearchResults();
  const isAreaSearch = isRegionId(region);
  const { area: regionArea, isError: isRegionAreaError } = useRegionArea(
    region,
    i18n.language,
    String(regionMiles),
  );
  // Until the outline arrives the map waits, so it moves once. If it fails,
  // the results frame the view.
  const awaitSearchArea = isAreaSearch && !regionArea && !isRegionAreaError;
  const searchArea = regionArea?.geometry;
  // Only the radius the results were searched with: a stale one while the
  // next loads would misdescribe them.
  const searchReach =
    regionArea?.reach?.miles === regionMiles
      ? regionArea.reach.geometry
      : undefined;
  // When the page holds every result, the pins could add nothing to it.
  const isWholeSearchOnPage = totalResults <= results.length;
  const { pins, isLoading: isLoadingPins } = useSearchPins(
    isWholeSearchOnPage ? null : pinsQuery,
  );
  const coords = useAtomValue(userCoordinatesAtom);
  const deviceLocation = useGrantedDeviceLocation();

  // An area search shows its outline, and neither point.
  const userLocation = isAreaSearch ? null : deviceLocation;
  const searchLat = searchCoordinates?.[1];
  const searchLng = searchCoordinates?.[0];
  const searchLocation = useMemo((): [number, number] | null => {
    const point: [number, number] = [searchLng ?? NaN, searchLat ?? NaN];
    if (isAreaSearch || !isValidCoordinate(point)) return null;
    // "Use my location" searches from the device: one dot, not two.
    if (
      userLocation &&
      distanceBetweenCoordsInMiles(point, userLocation) < SAME_PLACE_MILES
    ) {
      return null;
    }
    return point;
  }, [isAreaSearch, searchLat, searchLng, userLocation]);

  // A point search with a radius outlines it, as an area search its Region.
  const radiusMiles = isAreaSearch ? 0 : pointMiles;
  const searchRadius = useMemo(() => {
    const point: [number, number] = [searchLng ?? NaN, searchLat ?? NaN];
    if (radiusMiles <= 0 || !isValidCoordinate(point)) return undefined;
    return toCirclePolygon(point, radiusMiles);
  }, [radiusMiles, searchLat, searchLng]);
  const mapArea = searchArea ?? searchRadius;
  const mapAreaKind = searchArea ? 'region' : 'radius';

  useEffect(() => {
    const header = document.getElementById(HEADER_ID);
    if (header) {
      setHeaderHeight(header.clientHeight);
    }
  }, []);

  useEffect(() => {
    if (!phoneView || !headerHeight || !mapRef.current) return;
    const { top } = mapRef.current.getBoundingClientRect();
    window.scrollTo(0, Math.max(top + window.scrollY - PHONE_PINNED_HEIGHT, 0));
  }, [phoneView, headerHeight]);

  const pagePins = useMemo(() => results.map(toPin), [results]);

  // Memoize to prevent unecessary map re-renders
  const pageMarkers = useMemo(
    () => pagePins.map((pin) => toMarker([pin], coords, t)),
    [coords, pagePins, t],
  );

  // With the flag on, the page's results are circles from the first render;
  // the rest of the search joins them once its pins arrive.
  const mapPoints = useMemo(() => {
    if (!pinsQuery) return null;

    const onPage = new Set(pagePins.map((pin) => pin.id));

    // The page comes first, so a shared address is known by a result in the list.
    return groupPinsBySite([
      ...pagePins,
      ...omitPagePins(pins ?? NO_PINS, pagePins),
    ]).map((site) => ({
      ...toMarker(site, coords, t, { listIds: onPage, isLazy: true }),
      inList: onPage.has(site[0].id),
    }));
  }, [coords, pagePins, pins, pinsQuery, t]);

  // The legend explains only what the map shows.
  const legendRows = useMemo(
    () => ({
      inList: mapPoints?.some((point) => point.inList) ?? false,
      other: mapPoints?.some((point) => !point.inList) ?? false,
      site: mapPoints?.some((point) => (point.count ?? 1) > 1) ?? false,
    }),
    [mapPoints],
  );

  // With circles, the markers are only how a keyboard reaches the list's circles.
  const mapMarkers = useMemo(
    () => mapPoints?.filter((point) => point.inList) ?? pageMarkers,
    [mapPoints, pageMarkers],
  );

  if (headerHeight === 0) return null;

  return (
    <div
      ref={mapRef}
      className={cn(
        'order-last h-[320px] w-full p-[10px] lg:sticky lg:top-[105px] lg:h-[var(--search-map-height)] lg:flex-1',
        appConfig.newLayout?.enabled && 'xl:top-[144px]',
        phoneView && 'max-md:h-[calc(100dvh-6.5rem)]',
      )}
      style={
        {
          '--search-map-height': `calc(100vh - ${headerHeight}px)`,
        } as CSSProperties
      }
    >
      <div className="relative h-full w-full rounded-lg">
        {/* A map that fails never costs the reader the list. It first drops
            what the flag added, then falls back to a message. */}
        <ErrorBoundary
          appConfig={appConfig}
          resetKey={results}
          fallback={
            <ErrorBoundary
              appConfig={appConfig}
              resetKey={results}
              fallback={<MapErrorFallback error="Failed to load map" />}
            >
              <MapRenderer
                markers={pageMarkers}
                searchArea={mapArea}
                searchAreaKind={mapAreaKind}
                searchReach={searchReach}
                usersLocation={userLocation}
                disableUserLocation
                searchLocation={searchLocation}
                awaitSearchArea={awaitSearchArea}
              />
            </ErrorBoundary>
          }
        >
          <MapRenderer
            markers={mapMarkers}
            points={mapPoints ?? undefined}
            searchArea={mapArea}
            searchAreaKind={mapAreaKind}
            searchReach={searchReach}
            usersLocation={userLocation}
            disableUserLocation
            searchLocation={searchLocation}
            awaitSearchArea={awaitSearchArea}
          />
          {((mapPoints && mapPoints.length > 0) ||
            regionArea ||
            searchRadius ||
            userLocation ||
            searchLocation) && (
            <MapLegend
              rows={legendRows}
              locations={{
                user: Boolean(userLocation),
                search: Boolean(searchLocation),
                // As on the map: dots among circles, pins among pins.
                shape: mapPoints ? 'dot' : 'pin',
              }}
              isLoadingPins={isLoadingPins}
              searchAreaName={regionArea?.name}
              searchReachMiles={searchReach ? regionMiles : undefined}
              searchRadiusMiles={searchRadius ? radiusMiles : undefined}
            />
          )}
        </ErrorBoundary>
      </div>
    </div>
  );
}
