/**
 * Coverage rules (docs/landing-pages.md, "Coverage"): whether a live page is
 * listed (indexed, in sitemaps and links), `noindex` or redirected to a
 * bigger area, from its stored result count and the tenant's two minimums.
 * Pure: the CMS stores the decisions, the admin preview and the impact line
 * compute them for counts that are not stored yet.
 */
import type { LandingRegionType } from './types';

export type CoverageVisibility = 'listed' | 'noindex' | 'redirect';

/** A minimum of results; -1 or 0 is off. */
export type CoverageSettings = {
  indexMinResults: number;
  redirectMinResults: number;
};

export const COVERAGE_OFF: CoverageSettings = {
  indexMinResults: -1,
  redirectMinResults: -1,
};

/** The settings as stored (missing values are off). */
export function coverageSettings(
  value:
    | {
        indexMinResults?: number | null;
        redirectMinResults?: number | null;
      }
    | null
    | undefined,
): CoverageSettings {
  return {
    indexMinResults: value?.indexMinResults ?? -1,
    redirectMinResults: value?.redirectMinResults ?? -1,
  };
}

/**
 * Whether a count is under a minimum. Off minimums (-1, 0) and pages not
 * counted yet are never under.
 */
export const isBelow = (
  count: number | null | undefined,
  minimum: number,
): boolean =>
  minimum > 0 && count !== null && count !== undefined && count < minimum;

export type CoveragePage<K> = {
  key: K;
  topicId: string | number;
  regionId: string;
  regionType: LandingRegionType;
  regionState: string;
  countyId?: string | null;
  resultCount: number | null | undefined;
};

export type CoverageDecision<K> = {
  visibility: CoverageVisibility;
  /** The bigger-area page, when `redirect`. */
  target: K | null;
  /** Pages climbed to reach the target: 1 or 2. */
  hops: number;
};

/** The bigger areas of a region, nearest first. */
const parentRegionIds = (page: CoveragePage<unknown>): string[] =>
  page.regionType === 'place'
    ? [page.countyId, `state:${page.regionState}`].filter((id): id is string =>
        Boolean(id),
      )
    : page.regionType === 'county'
      ? [`state:${page.regionState}`]
      : [];

/**
 * A decision for each of `pages` (one tenant's live pages, every topic):
 *
 * - a city or county page under the redirect minimum goes to the nearest
 *   live page of its topic that is not (its county, then its state); with
 *   none, it stays;
 * - a page that does not redirect and is under the indexing minimum is
 *   `noindex`;
 * - every other page is listed.
 *
 * A target is never itself redirected, so redirects never chain.
 */
export function planCoverage<K>(
  pages: readonly CoveragePage<K>[],
  settings: CoverageSettings,
): Map<K, CoverageDecision<K>> {
  const byPair = new Map<string, CoveragePage<K>>();
  for (const page of pages) {
    byPair.set(`${page.topicId}|${page.regionId}`, page);
  }

  const decisions = new Map<K, CoverageDecision<K>>();
  for (const page of pages) {
    let target: CoveragePage<K> | null = null;
    let hops = 0;
    if (isBelow(page.resultCount, settings.redirectMinResults)) {
      for (const regionId of parentRegionIds(page)) {
        const parent = byPair.get(`${page.topicId}|${regionId}`);
        if (!parent) continue;
        hops++;
        if (!isBelow(parent.resultCount, settings.redirectMinResults)) {
          target = parent;
          break;
        }
      }
    }
    decisions.set(
      page.key,
      target
        ? { visibility: 'redirect', target: target.key, hops }
        : {
            visibility: isBelow(page.resultCount, settings.indexMinResults)
              ? 'noindex'
              : 'listed',
            target: null,
            hops: 0,
          },
    );
  }
  return decisions;
}

/** How many pages each visibility has. */
export function coverageTotals(
  decisions: Iterable<CoverageDecision<unknown>>,
): Record<CoverageVisibility, number> {
  const totals = { listed: 0, noindex: 0, redirect: 0 };
  for (const decision of decisions) totals[decision.visibility]++;
  return totals;
}
