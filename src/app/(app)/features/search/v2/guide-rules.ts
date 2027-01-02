import { isEverywhereLocation } from '@/app/(app)/shared/lib/search-utils';

import { isPickedPlace, type PlaceBeforeChange } from './landing';
import { GUIDE_LIMIT } from './v2-contract';

export const MIN_PLACE_LOADING_MS = 800;
export const LOCATION_STEP = 'location';

export function skipLocationChanges(asked: string[]): { asked: string[] } {
  return { asked: [...asked, LOCATION_STEP] };
}

export function showBottomBar({
  waiting,
  showBar,
  isPending,
  placeSaving,
}: {
  waiting: boolean;
  showBar: boolean;
  isPending: boolean;
  placeSaving: boolean;
}): boolean {
  return !waiting && showBar && !isPending && !placeSaving;
}

export type ClearTo = 'empty' | 'everywhere';

export type GuideStep =
  'location' | 'question' | 'nothing-fits' | 'loading' | 'finished';

export function guideStepOf({
  loaded,
  isPending,
  awaitsNewPlace,
  crisisShown,
  showLocation,
  hasQuestion,
  nothingFits,
}: {
  loaded: boolean;
  isPending: boolean;
  awaitsNewPlace: boolean;
  crisisShown: boolean;
  showLocation: boolean;
  hasQuestion: boolean;
  nothingFits: boolean;
}): GuideStep {
  const step = showLocation
    ? 'location'
    : hasQuestion
      ? 'question'
      : nothingFits
        ? 'nothing-fits'
        : 'loading';
  const settled = loaded && !isPending && !awaitsNewPlace;
  return settled && (crisisShown || step === 'loading') ? 'finished' : step;
}

export function excludesEverywhere({
  isStandalone,
  clearTo,
  requireLocation,
}: {
  isStandalone: boolean;
  clearTo: ClearTo;
  requireLocation: boolean;
}): boolean {
  return isStandalone || (clearTo === 'empty' && requireLocation);
}

export function hasSavedLocation({
  urlLocation,
  urlCoords,
  searchLocation,
  searchCoordinates,
  searchRegion,
  requireLocation = false,
  replacedPlace,
}: {
  requireLocation?: boolean;
  replacedPlace?: PlaceBeforeChange | null;
  urlLocation: string | null;
  urlCoords: string | null;
  searchLocation: string | null | undefined;
  searchCoordinates: number[] | string | null | undefined;
  searchRegion: string | null | undefined;
}): boolean {
  if (urlLocation || urlCoords) return true;
  const place = replacedPlace ?? {
    location: searchLocation,
    coordinates: searchCoordinates,
    region: searchRegion,
  };
  if (!place.location) return false;
  if (isEverywhereLocation(place.location)) return !requireLocation;
  return isPickedPlace(place.coordinates, place.region);
}

export const KEEPS_GUIDE_OPEN_SELECTOR =
  'header, [role="dialog"], [data-slot="sheet-overlay"], [data-quick-exit], [data-focus-proxy]';

export function keepsGuideOpen(target: EventTarget | null): boolean {
  const element = target as { closest?: (selector: string) => unknown } | null;
  if (!element || typeof element.closest !== 'function') return false;
  return Boolean(element.closest(KEEPS_GUIDE_OPEN_SELECTOR));
}

export function asksLocationStep({
  locationDone,
  isEmergency,
  used,
  onPage,
  hasGuideQuestion,
  requireLocation,
}: {
  locationDone: boolean;
  isEmergency: boolean;
  used: number;
  onPage: boolean;
  hasGuideQuestion: boolean;
  requireLocation: boolean;
}): boolean {
  if (locationDone || isEmergency) return false;
  if (requireLocation) return true;
  return used < GUIDE_LIMIT && (!onPage || hasGuideQuestion || used > 0);
}

export function placeWriteStillValid({
  scheduledParams,
  currentParams,
}: {
  scheduledParams: string;
  currentParams: string;
}): boolean {
  return scheduledParams === currentParams;
}

export function canSubmitSearch({
  alreadySubmitted,
  isBusy,
}: {
  alreadySubmitted: boolean;
  isBusy: boolean;
}): boolean {
  return !alreadySubmitted && !isBusy;
}

export function emptySubmitNavigates({
  typed,
  pageHasQuery,
}: {
  typed: boolean;
  pageHasQuery: boolean;
}): boolean {
  return typed || !pageHasQuery;
}

export function blocksResultsWithoutLocation({
  requireLocation,
  hasLocation,
}: {
  requireLocation: boolean;
  hasLocation: boolean;
}): boolean {
  return requireLocation && !hasLocation;
}

export function resultsBlockedWithoutPlace({
  requireLocation,
  ...place
}: { requireLocation: boolean } & Parameters<
  typeof hasSavedLocation
>[0]): boolean {
  return blocksResultsWithoutLocation({
    requireLocation,
    hasLocation: hasSavedLocation({ ...place, requireLocation }),
  });
}
