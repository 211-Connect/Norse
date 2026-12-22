'use client';

import { formatAddressForDisplay } from '@/app/(app)/shared/lib/utils';
import {
  type Favorite as FavoriteType,
  getFavoriteResourceId,
} from '@/app/(app)/shared/store/favorites';
import { ResultType } from '@/app/(app)/shared/store/results';
import { transformFacetsToArray } from '@/app/(app)/shared/utils/toFacetsWithTranslation';
import { ResourceTranslationOpenApiDto } from '@/lib/api/generated/data-contracts';
import { Resource } from '@/types/resource';
import { isValidCoordinate } from '@/utils/isValidCoordinate';

export type RemoveFromListHandler = (
  listId: string,
  favoriteId: string,
) => void;

const LOCAL_LIST_ID = 'local';

export function favoriteToResult(
  favorite: FavoriteType,
  locale: string,
  currentListId?: string,
  onRemoveFromList?: RemoveFromListHandler,
): ResultType {
  const translations =
    'translations' in favorite && Array.isArray(favorite.translations)
      ? favorite.translations
      : [];
  const facetsEn = 'facetsEn' in favorite ? favorite.facetsEn : undefined;
  const displayName =
    'displayName' in favorite && typeof favorite.displayName === 'string'
      ? favorite.displayName
      : undefined;
  const displayPhoneNumber =
    'displayPhoneNumber' in favorite &&
    typeof favorite.displayPhoneNumber === 'string'
      ? favorite.displayPhoneNumber
      : undefined;
  const rawTranslation =
    'translation' in favorite ? favorite.translation : undefined;
  const translation = (rawTranslation ||
    translations?.find(
      (el) => el.locale === locale,
    )) as ResourceTranslationOpenApiDto;

  const address = favorite.addresses?.find(
    (el) => el.rank === 1 && el.type === 'physical',
  );
  const displayAddress = formatAddressForDisplay(address);

  const transformedFacets = transformFacetsToArray(facetsEn, {}, locale);

  return {
    _id: favorite._id ?? '',
    id: getFavoriteResourceId(favorite),
    alert: translation?.alert ?? null,
    alertStartDate: translation?.alertStartDate ?? null,
    address: displayAddress ?? '',
    summary:
      translation?.serviceSummary ?? translation?.serviceDescription ?? '',
    description: translation?.serviceDescription ?? '',
    location:
      (favorite.location as
        { type: 'Point'; coordinates: number[] } | null | undefined) ?? null,
    locationName: favorite.locationName ?? null,
    organizationAlternateName: favorite.organizationAlternateName ?? null,
    name: (translation?.displayName ?? displayName) || '',
    phone: displayPhoneNumber || '',
    attribution: favorite.attribution ?? null,
    priority: 0,
    serviceName: translation?.serviceName ?? '',
    website: favorite.website ?? '',
    taxonomies: translation?.taxonomies ?? [],
    facets: transformedFacets.length > 0 ? transformedFacets : null,
    attributeValues: translation?.attributeValues ?? {},
    applicationProcess: translation?.applicationProcess ?? null,
    eligibility: translation?.eligibilities ?? null,
    hours: translation?.hours ?? null,
    currentListId,
    onRemoveFromList,
  };
}

/**
 * A favorite's dot on the list's map. Its id is its card's (`_id` in
 * `favoriteToResult`), which a click scrolls to: on some tenants the resource
 * id differs from it (see `getFavoriteResourceId`) and would find no card.
 */
export function favoriteToMarker(favorite: FavoriteType) {
  const coordinates = favorite.location?.coordinates;

  return {
    id: favorite._id ?? '',
    coordinates: isValidCoordinate(coordinates)
      ? (coordinates as [number, number])
      : undefined,
  };
}

export function resourceToLocalFavoriteResult(
  resource: Resource,
  onRemoveFromList: RemoveFromListHandler,
): ResultType {
  return {
    _id: resource.id,
    id: resource.id,
    alert: resource.alert,
    alertStartDate: resource.alertStartDate ?? null,
    address: resource.address ?? '',
    summary: resource.description ?? '',
    description: resource.description ?? '',
    location: resource.location?.coordinates
      ? {
          type: 'Point',
          coordinates: resource.location.coordinates,
        }
      : null,
    locationName: resource.locationName ?? null,
    organizationAlternateName: resource.organizationAlternateName ?? null,
    name: resource.name ?? '',
    phone: resource.phone ?? '',
    attribution: resource.attribution ?? null,
    priority: 0,
    serviceName: resource.serviceName ?? '',
    website: resource.website ?? null,
    taxonomies: resource.categories ?? [],
    facets: resource.facets ?? null,
    attributeValues: resource.attributeValues ?? {},
    applicationProcess: resource.applicationProcess ?? null,
    eligibility: resource.eligibilities ?? null,
    hours: resource.hours ?? null,
    currentListId: LOCAL_LIST_ID,
    onRemoveFromList,
  };
}
