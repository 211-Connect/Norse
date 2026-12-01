'use client';

import { CircleSlash, CornerUpRight, EyeOff } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import {
  type CoverageSettings,
  isBelow,
  planCoverage,
} from '@/app/(app)/features/landing-pages/lib/coverage';
import type {
  CoverageRow,
  PreviewPair,
} from '@/payload/services/landingPagesCoverage';

export type PreviewCoverageData = {
  pairs: PreviewPair[];
  parents: CoverageRow[];
  settings: CoverageSettings;
};

/** Pairs per request; one request at a time (the server runs 4 searches). */
const BATCH = 25;

const LEVEL: Record<string, string> = {
  state: 'state page',
  county: 'county page',
  place: 'city page',
};

/**
 * The new pages of an Apply changes preview with their result counts
 * (docs/landing-pages.md, "Coverage"): counted in the background, marked
 * when a page has no results, would redirect to a bigger area or would not
 * be indexed with the current minimums. Apply does not wait for it.
 */
export function LandingPreviewCoverage({
  tenantId,
  totalCreates,
  coverage,
}: {
  tenantId: string;
  totalCreates: number;
  coverage: PreviewCoverageData;
}) {
  const { pairs, parents, settings } = coverage;
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stopped = false;
    void (async () => {
      for (let i = 0; i < pairs.length && !stopped; i += BATCH) {
        const batch = pairs
          .slice(i, i + BATCH)
          .map(({ key, topicId, region }) => ({ key, topicId, region }));
        try {
          const response = await fetch(
            '/api/landing-pages/admin/preview-counts',
            {
              method: 'POST',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ tenantId, pairs: batch }),
            },
          );
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const body = (await response.json()) as {
            counts: Record<string, number | null>;
          };
          if (!stopped)
            setCounts((previous) => ({ ...previous, ...body.counts }));
        } catch {
          if (!stopped) setFailed(true);
          return;
        }
      }
    })();
    return () => {
      stopped = true;
    };
  }, [pairs, tenantId]);

  const decisions = useMemo(
    () =>
      planCoverage<string>(
        [
          ...parents.map((row) => ({ ...row, key: `#${row.id}` })),
          ...pairs.map((pair) => ({
            key: pair.key,
            topicId: pair.topicId,
            regionId: pair.region.id,
            regionType: pair.region.type,
            regionState: pair.region.state,
            countyId: pair.region.countyId,
            resultCount: counts[pair.key],
          })),
        ],
        settings,
      ),
    [pairs, parents, settings, counts],
  );
  const levelOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of parents) map.set(`#${row.id}`, row.regionType);
    for (const pair of pairs) map.set(pair.key, pair.region.type);
    return map;
  }, [pairs, parents]);

  if (pairs.length === 0) return null;
  const counted = pairs.filter((pair) => pair.key in counts).length;
  let empty = 0;
  let redirects = 0;
  let hidden = 0;
  for (const pair of pairs) {
    const decision = decisions.get(pair.key);
    if (counts[pair.key] === 0) empty++;
    if (decision?.visibility === 'redirect') redirects++;
    if (decision?.visibility === 'noindex') hidden++;
  }

  return (
    <details className="landing-coverage" open>
      <summary>
        New pages: {counted < pairs.length ? `counting ${counted} of ` : ''}
        {pairs.length.toLocaleString()}
        {totalCreates > pairs.length &&
          ` (the first ${pairs.length.toLocaleString()} of ${totalCreates.toLocaleString()})`}
        {' · '}
        {empty} with no results · {redirects} would redirect · {hidden} would
        not be indexed
      </summary>
      {failed && (
        <p className="landing-coverage__error">
          Counting stopped: try the preview again. Apply works either way.
        </p>
      )}
      <div className="landing-coverage__scroll">
        <table className="landing-coverage__table">
          <thead>
            <tr>
              <th>Page</th>
              <th>Results</th>
              <th>With the current minimums</th>
            </tr>
          </thead>
          <tbody>
            {pairs.map((pair) => {
              const count = counts[pair.key];
              const decision = decisions.get(pair.key);
              const known = pair.key in counts;
              return (
                <tr key={pair.key}>
                  <td>{pair.label}</td>
                  <td className="landing-coverage__count">
                    {!known
                      ? '…'
                      : count === null
                        ? '?'
                        : count.toLocaleString()}
                  </td>
                  <td>
                    <span className="landing-coverage__marks">
                      {count === 0 && (
                        <span title="No results">
                          <CircleSlash aria-hidden="true" size={14} /> No
                          results
                        </span>
                      )}
                      {decision?.visibility === 'redirect' &&
                        decision.target && (
                          <span title="Visitors go to a bigger area">
                            <CornerUpRight aria-hidden="true" size={14} />{' '}
                            Redirects to the{' '}
                            {LEVEL[levelOf.get(decision.target) ?? ''] ??
                              'bigger area'}
                          </span>
                        )}
                      {decision?.visibility === 'noindex' && (
                        <span title="noindex, left out of sitemaps and links">
                          <EyeOff aria-hidden="true" size={14} /> Not indexed
                        </span>
                      )}
                      {known &&
                        count !== null &&
                        count > 0 &&
                        decision?.visibility === 'listed' &&
                        isBelow(count, settings.redirectMinResults) && (
                          <span title="No bigger-area page has enough results">
                            Few results; no bigger area to send visitors to
                          </span>
                        )}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}
