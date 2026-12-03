import { isEverywhereLocation } from '@/app/(app)/shared/lib/search-utils';

import { isPickedPlace } from './landing';
import { GUIDE_LIMIT } from './v2-contract';

export const MIN_PLACE_LOADING_MS = 800;

export function showBottomBar({
  waiting,
  showBar,
  isPending,
  placeSaving,
  typingPlace = false,
}: {
  waiting: boolean;
  showBar: boolean;
  isPending: boolean;
  placeSaving: boolean;
  typingPlace?: boolean;
}): boolean {
  return !waiting && showBar && !isPending && !placeSaving && !typingPlace;
}

export function hasSavedLocation({
  urlLocation,
  urlCoords,
  searchLocation,
  searchCoordinates,
  searchRegion,
}: {
  urlLocation: string | null;
  urlCoords: string | null;
  searchLocation: string | null | undefined;
  searchCoordinates: number[] | string | null | undefined;
  searchRegion: string | null | undefined;
}): boolean {
  if (urlLocation || urlCoords) return true;
  if (!searchLocation) return false;
  return (
    isEverywhereLocation(searchLocation) ||
    isPickedPlace(searchCoordinates, searchRegion)
  );
}

export const KEEPS_GUIDE_OPEN_SELECTOR =
  'header, [role="dialog"], [data-slot="sheet-overlay"], [data-quick-exit]';

export function keepsGuideOpen(target: EventTarget | null): boolean {
  const element = target as { closest?: (selector: string) => unknown } | null;
  if (!element || typeof element.closest !== 'function') return false;
  return Boolean(element.closest(KEEPS_GUIDE_OPEN_SELECTOR));
}

export function canGoBackFrom({
  onPage,
  asked,
  lastBackIdx,
  locationStep,
  emergencyId,
}: {
  onPage: boolean;
  asked: string[];
  lastBackIdx: number;
  locationStep: string;
  emergencyId: string;
}): boolean {
  if (!onPage || lastBackIdx < 0) return false;
  const previous = asked[asked.length - 1];
  return previous !== locationStep && previous !== emergencyId;
}

export function asksLocationStep({
  locationDone,
  isEmergency,
  used,
  onPage,
  hasQuestions,
  requireLocation,
}: {
  locationDone: boolean;
  isEmergency: boolean;
  used: number;
  onPage: boolean;
  hasQuestions: boolean;
  requireLocation: boolean;
}): boolean {
  if (locationDone || isEmergency) return false;
  if (requireLocation) return true;
  return used < GUIDE_LIMIT && (!onPage || hasQuestions || used > 0);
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
    hasLocation: hasSavedLocation(place),
  });
}
