import type { Page } from '@playwright/test';

import { getCurrentTenant } from '../fixtures/tenants';
import { isLocationRequiredLive } from './live-config';
import { pickPlaceInGuide } from './questions';

/**
 * Where a site's live config requires a place, the search asks "Where should
 * we look?" before any result and offers no Skip. Where it does not, nothing
 * is asked and nothing is done.
 */
export async function answerPlaceQuestionIfRequired(
  page: Page,
  place = getCurrentTenant().testLocation,
) {
  if (!isLocationRequiredLive()) return;
  await pickPlaceInGuide(page, place);
}

/** `place` for an address that opens results; `undefined` where no place is needed. */
export function placeIfRequired<Place>(place: Place): Place | undefined {
  return isLocationRequiredLive() ? place : undefined;
}
