import type { CollectionAfterChangeHook } from 'payload';

import { coverageSettings } from '@/app/(app)/features/landing-pages/lib/coverage';
import { createLogger } from '@/lib/logger';
import type { ResourceDirectory } from '@/payload/payload-types';

const log = createLogger('updateLandingCoverage');

/**
 * Stores the landing pages' coverage decisions again when a coverage
 * minimum changes (docs/landing-pages.md, "Coverage"). Uses the saved
 * document's values: the save is not committed yet.
 */
export const updateLandingCoverageAfterChange: CollectionAfterChangeHook<
  ResourceDirectory
> = async ({ doc, previousDoc, operation }) => {
  if (operation !== 'update' || !doc.featureFlags?.enableLandingPages) {
    return doc;
  }
  const next = coverageSettings(doc.landingPages);
  const previous = coverageSettings(previousDoc?.landingPages);
  if (
    next.indexMinResults === previous.indexMinResults &&
    next.redirectMinResults === previous.redirectMinResults
  ) {
    return doc;
  }
  const tenantId = typeof doc.tenant === 'string' ? doc.tenant : doc.tenant?.id;
  if (!tenantId) return doc;
  try {
    const { updateLandingCoverage } =
      await import('@/payload/services/landingPagesCoverage');
    await updateLandingCoverage(tenantId, next);
  } catch (err) {
    // The nightly count stores them again.
    log.error({ err, tenantId }, 'Updating landing page coverage failed');
  }
  return doc;
};
