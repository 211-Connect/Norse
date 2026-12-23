'use client';

import { createLogger } from '@/lib/logger';
import { areaDistance, isRegionId } from '@/types/areaSearch';

import type { SearchLocationGeocode } from '../store/search';

import { RefusedLookupError } from './refused-lookup';
import { reverseGeocode } from '../serverActions/geocoding/reverseGeocode';

const log = createLogger('search-location-meta');

interface LocationMeta {
  city: string;
  zipCode: string;
  county: string;
}

const EMPTY_LOCATION_META: LocationMeta = {
  city: '',
  zipCode: '',
  county: '',
};

const LOCATION_META_LIMIT = 20;
const locationMetaByPoint = new Map<string, Promise<LocationMeta>>();

async function reverseLocationMeta(
  coordinates: number[],
  tenantId: string,
): Promise<LocationMeta> {
  const results = await reverseGeocode(coordinates.join(','), {
    locale: 'en',
    tenantId,
    provider: 'opencage',
  });
  // Refused: thrown so the point is asked again, see `getLocationMeta`.
  if (!results) throw new RefusedLookupError();
  const hit = results.find((result) => result.type === 'coordinates');

  return {
    city: hit?.place ?? '',
    zipCode: hit?.postcode ?? '',
    county: hit?.district ?? '',
  };
}

function getLocationMeta(
  coordinates: number[],
  tenantId: string,
): Promise<LocationMeta> {
  if (coordinates.length !== 2) return Promise.resolve(EMPTY_LOCATION_META);

  const key = `${tenantId}:${coordinates.join(',')}`;
  const known = locationMetaByPoint.get(key);
  if (known) return known;

  const pending = reverseLocationMeta(coordinates, tenantId).catch((error) => {
    // Not kept, so the next search asks again.
    locationMetaByPoint.delete(key);
    // The search event still goes out, without the place names.
    if (!(error instanceof RefusedLookupError)) {
      log.warn({ err: error }, 'reverse geocode failed; location left empty');
    }
    return EMPTY_LOCATION_META;
  });
  locationMetaByPoint.set(key, pending);
  if (locationMetaByPoint.size > LOCATION_META_LIMIT) {
    const oldest = locationMetaByPoint.keys().next().value;
    if (oldest !== undefined) locationMetaByPoint.delete(oldest);
  }
  return pending;
}

export async function getSearchLocationMeta(
  searchCoordinates: number[],
  tenantId: string,
  selectedLocation?: SearchLocationGeocode | null,
  regionType = '',
): Promise<LocationMeta> {
  const selectedMeta =
    selectedLocation?.coordinates.length === 2 &&
    selectedLocation.coordinates.every(
      (coordinate, index) => coordinate === searchCoordinates[index],
    )
      ? {
          city: selectedLocation.place?.trim() ?? '',
          zipCode: selectedLocation.postcode?.trim() ?? '',
          county: selectedLocation.district?.trim() ?? '',
        }
      : null;

  if (selectedMeta && hasRequiredMetadata(selectedMeta, regionType)) {
    return selectedMeta;
  }

  const reverseMeta = await getLocationMeta(searchCoordinates, tenantId);
  if (!selectedMeta) return reverseMeta;

  return {
    city: selectedMeta.city || reverseMeta.city,
    zipCode: selectedMeta.zipCode || reverseMeta.zipCode,
    county: selectedMeta.county || reverseMeta.county,
  };
}

function hasRequiredMetadata(meta: LocationMeta, regionType: string): boolean {
  switch (regionType) {
    case 'state':
      return true;
    case 'county':
      return Boolean(meta.county);
    case 'place':
    case 'zip':
      return Boolean(meta.city && meta.county);
    default:
      return Boolean(meta.city && meta.zipCode && meta.county);
  }
}

export type SearchLocationPayload = {
  userCoordinates: string;
  searchCoordinates: string;
  searchCity: string;
  searchZipCode: string;
  searchCounty: string;
  userCity: string;
  userZipCode: string;
  userCounty: string;
  /** `area` with a region, `radius` with coordinates only, else empty. */
  searchMode: '' | 'area' | 'radius';
  /** Region id of an area search, e.g. `county:53033`; empty otherwise. */
  searchRegionId: string;
  /** `state`, `county`, `place` or `zip`; empty when not an area search. */
  searchRegionType: string;
  /**
   * Miles searched: around the point, or past the area's outline (`0` for
   * "Area only" or "Any"); `0` with no location. A string, like every Umami
   * event field.
   */
  searchRadius: string;
};

/**
 * An area search's coordinates are a point inside the area (the geocoder's
 * centre), so the city, ZIP and county reverse-geocoded from it describe that
 * one point, not the area. Keep only the levels the area itself pins down:
 * a state search has no city, ZIP or county; a county search no city or ZIP;
 * a place (city) search no ZIP. A ZIP search takes its ZIP from the id.
 */
function scopeMetaToRegion(
  meta: LocationMeta,
  regionType: string,
  regionCode: string,
): LocationMeta {
  switch (regionType) {
    case 'state':
      return EMPTY_LOCATION_META;
    case 'county':
      return { ...EMPTY_LOCATION_META, county: meta.county };
    case 'place':
      return { ...meta, zipCode: '' };
    case 'zip':
      return { ...meta, zipCode: regionCode };
    default:
      return meta;
  }
}

export async function buildSearchLocationPayload(
  searchCoordinates: number[],
  userCoordinates: number[],
  tenantId: string,
  searchRegion?: string | null,
  selectedLocation?: SearchLocationGeocode | null,
  searchDistance?: string | null,
): Promise<SearchLocationPayload> {
  const regionId = isRegionId(searchRegion) ? searchRegion : '';
  const pointMiles = Number(searchDistance);
  const searchRadius = regionId
    ? (areaDistance(searchDistance) ?? 0)
    : searchCoordinates.length === 2 &&
        Number.isFinite(pointMiles) &&
        pointMiles > 0
      ? pointMiles
      : 0;
  const [regionType = '', regionCode = ''] = regionId
    ? regionId.split(':')
    : [];

  const [rawSearchMeta, userMeta] = await Promise.all([
    regionType === 'state'
      ? EMPTY_LOCATION_META
      : getSearchLocationMeta(
          searchCoordinates,
          tenantId,
          selectedLocation,
          regionType,
        ),
    getLocationMeta(userCoordinates, tenantId),
  ]);
  const searchMeta = regionId
    ? scopeMetaToRegion(rawSearchMeta, regionType, regionCode)
    : rawSearchMeta;

  return {
    searchCoordinates: searchCoordinates.join(',') ?? '',
    userCoordinates: userCoordinates.join(',') ?? '',
    searchCity: searchMeta.city,
    searchZipCode: searchMeta.zipCode,
    searchCounty: searchMeta.county,
    userCity: userMeta.city,
    userZipCode: userMeta.zipCode,
    userCounty: userMeta.county,
    searchMode: regionId
      ? 'area'
      : searchCoordinates.length === 2
        ? 'radius'
        : '',
    searchRegionId: regionId,
    searchRegionType: regionType,
    searchRadius: String(searchRadius),
  };
}
