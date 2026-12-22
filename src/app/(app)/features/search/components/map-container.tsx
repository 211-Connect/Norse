'use client';

import { useAtomValue } from 'jotai';
import { useSearchParams } from 'next/navigation';
import { CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ErrorBoundary } from '@/app/(app)/features/error/components/error-boundary';
import { MapErrorFallback } from '@/app/(app)/shared/components/map/map-error-fallback';
import {
  FRAME_RESULT_COUNT,
  type MarkerDef,
  toCirclePolygon,
} from '@/app/(app)/shared/components/map/map-shared';
import { MapRenderer } from '@/app/(app)/shared/components/map/map-renderer';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { useSavedResourceIds } from '@/app/(app)/shared/hooks/use-saved-resource-ids';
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
  isSavedSite,
  omitPagePins,
} from '../utils/map-pins';
import { useGrantedDeviceLocation } from '../hooks/useGrantedDeviceLocation';
import { useRegionArea } from '../hooks/useRegionArea';
import {
  activeNeedTabAtom,
  needTabSwitchingAtom,
  visibleCardIdsAtom,
} from '../v2/need-tab-state';
import { useSearchPins } from '../hooks/useSearchPins';
import { searchPointOf } from '../utils/fold-miles';
import { CARD_PARAM, VIEW_PARAM } from '../v2/url-view-state';
import { useAddLocationAt } from '../hooks/useAddLocationAt';
import { MapLegend } from './map-legend';
import { PinCard } from './pin-card';

const NO_PINS: SearchPin[] = [];

const renderPinCard = (cardId: string, onLeave: () => void) => (
  <PinCard key={cardId} cardId={cardId} onLeave={onLeave} />
);

const renderHoverCard = (cardId: string, onLeave: () => void) => (
  <PinCard key={cardId} cardId={cardId} onLeave={onLeave} keepsList />
);

/** About 100 m: a searched point this close to the device is the device. */
const SAME_PLACE_MILES = 0.062;

const toPin = (result: ResultType): SearchPin => ({
  id: result._id,
  resourceId: result.id,
  name: result.name,
  address: result.address,
  coordinates: result?.location?.coordinates as Coords | undefined,
});

/** A site's marker: its hover label lists each service name, one under the other. */
const toMarker = (
  site: PinSite,
  savedIds: ReadonlySet<string>,
): MarkerDef => {
  const [first] = site;
  const names = site.flatMap((pin) => (pin.name ? [pin.name] : []));

  return {
    id: first.id,
    coordinates: first.coordinates,
    label: names.join('\n') || undefined,
    ...(site.length > 1 && { count: site.length }),
    ...(isSavedSite(site, savedIds) && { saved: true }),
  };
};

export function MapContainer({
  phoneView = false,
  className,
}: {
  phoneView?: boolean;
  className?: string;
}) {
  const appConfig = useAppConfig();
  const savedIds = useSavedResourceIds();
  const [headerHeight, setHeaderHeight] = useState(0);
  const mapRef = useRef<HTMLDivElement>(null);

  const { i18n } = useTranslation('page-search');
  const {
    results,
    totalResults,
    pinsQuery,
    region,
    regionMiles,
    coordinates: searchCoordinates,
    pointMiles = 0,
    isLoadingResults,
  } = useSearchResults();
  const isAreaSearch = isRegionId(region);
  const {
    area: regionArea,
    isError: isRegionAreaError,
    isLoading: isLoadingArea,
  } = useRegionArea(region, i18n.language, String(regionMiles));
  // Until the outline arrives the map waits, so it moves once. If it fails,
  // the results frame the view.
  const awaitSearchArea = isAreaSearch && !regionArea && !isRegionAreaError;
  const searchArea = regionArea?.geometry;
  const visibleIds = useAtomValue(visibleCardIdsAtom);
  const isSwitchingTab = useAtomValue(needTabSwitchingAtom);
  const activeTab = useAtomValue(activeNeedTabAtom);
  const { pagePins, cardOfPin } = useMemo(() => {
    const pagePins: SearchPin[] = [];
    const cardOfPin = new Map<string, string>();
    for (const result of results) {
      if (visibleIds && !visibleIds.has(result._id)) continue;
      pagePins.push(toPin(result));
      for (const follower of result.followers ?? []) {
        pagePins.push(toPin(follower));
        cardOfPin.set(follower._id, result._id);
      }
    }
    return { pagePins, cardOfPin };
  }, [results, visibleIds]);
  // Only the radius the results were searched with: a stale one while the
  // next loads would misdescribe them.
  const searchReach =
    regionArea?.reach?.miles === regionMiles
      ? regionArea.reach.geometry
      : undefined;
  // When the page holds every result, the pins could add nothing to it.
  const isWholeSearchOnPage =
    visibleIds !== null || totalResults <= pagePins.length;
  const { pins, isLoading: isLoadingPins } = useSearchPins(
    isWholeSearchOnPage ? null : pinsQuery,
  );
  const userCoords = useAtomValue(userCoordinatesAtom);
  const onAddLocation = useAddLocationAt();
  const v2 = appConfig.featureFlags.enableV2Api;
  const urlParams = useSearchParams();
  const urlCoords = urlParams?.get('coords');
  const townSearch = Boolean(region || (v2 && urlParams?.get('region')));
  const typedPoint = useMemo(
    () => (v2 && !region ? searchPointOf(urlCoords) : null),
    [v2, region, urlCoords],
  );
  const framePerson = v2 && !townSearch ? (typedPoint ?? userCoords) : null;
  const frameKey = useMemo(() => {
    const params = new URLSearchParams(urlParams?.toString());
    // How the search is looked at does not make it another search.
    params.delete(VIEW_PARAM);
    params.delete(CARD_PARAM);
    if (pinsQuery) params.delete('page');
    params.set('need_tab', activeTab);
    return params.toString();
  }, [urlParams, pinsQuery, activeTab]);
  const framePoints = useMemo(
    () =>
      results
        .filter((result) => !visibleIds || visibleIds.has(result._id))
        .slice(0, FRAME_RESULT_COUNT)
        .flatMap((result) => {
          const coordinates = result.location?.coordinates;
          return coordinates ? [coordinates as Coords] : [];
        }),
    [results, visibleIds],
  );
  const frameReady =
    !isLoadingResults && !isLoadingPins && !isLoadingArea && !isSwitchingTab;
  const deviceLocation = useGrantedDeviceLocation();

  // An area search shows its outline, and neither point.
  const userLocation = townSearch ? null : deviceLocation;
  const searchPoint = v2 ? typedPoint : searchCoordinates;
  const searchLat = searchPoint?.[1];
  const searchLng = searchPoint?.[0];
  const searchLocation = useMemo((): [number, number] | null => {
    const point: [number, number] = [searchLng ?? NaN, searchLat ?? NaN];
    if (townSearch || !isValidCoordinate(point)) return null;
    // "Use my location" searches from the device: one dot, not two.
    if (
      userLocation &&
      distanceBetweenCoordsInMiles(point, userLocation) < SAME_PLACE_MILES
    ) {
      return null;
    }
    return point;
  }, [townSearch, searchLat, searchLng, userLocation]);

  // A point search with a radius outlines it, as an area search its Region.
  const radiusMiles = townSearch ? 0 : pointMiles;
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

  // Memoize to prevent unecessary map re-renders
  const pageMarkers = useMemo(
    () =>
      pagePins.map((pin) => ({
        ...toMarker([pin], savedIds),
        ...(cardOfPin.has(pin.id) && { cardId: cardOfPin.get(pin.id) }),
      })),
    [cardOfPin, pagePins, savedIds],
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
    ]).map((site) => {
      const cardId = cardOfPin.get(site[0].id);
      return {
        ...toMarker(site, savedIds),
        memberIds: site.map((pin) => cardOfPin.get(pin.id) ?? pin.id),
        labelCardIds: site
          .filter((pin) => pin.name)
          .map((pin) => cardOfPin.get(pin.id) ?? pin.id),
        inList: onPage.has(site[0].id),
        ...(cardId && { cardId }),
      };
    });
  }, [cardOfPin, pagePins, pins, pinsQuery, savedIds]);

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
        phoneView && 'max-md:h-full max-md:p-0',
        v2 && 'lg:static lg:h-full',
        className,
      )}
      style={
        {
          '--search-map-height': `calc(100vh - ${headerHeight}px)`,
        } as CSSProperties
      }
    >
      <div
        className={cn(
          'relative h-full w-full rounded-lg',
          phoneView && 'phone-map',
        )}
      >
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
                framePerson={framePerson}
                fitCentral={v2}
                isV2={v2}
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
            framePerson={framePerson}
            fitCentral={v2}
            isV2={v2}
            {...(v2 && { frameKey, frameReady, framePoints })}
            {...(v2 && {
              renderPinCard: phoneView ? renderPinCard : renderHoverCard,
              pinCardOnHover: !phoneView,
            })}
            {...(v2 && { onAddLocation })}
          />
          {((mapPoints && mapPoints.length > 0) ||
            regionArea ||
            searchRadius ||
            userLocation ||
            searchLocation) && (
            <MapLegend
              v2={v2}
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
