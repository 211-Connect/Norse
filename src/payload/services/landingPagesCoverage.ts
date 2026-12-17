import { sql } from '@payloadcms/db-postgres';

import {
  type CoverageSettings,
  type CoverageVisibility,
  coverageSettings,
  planCoverage,
} from '@/app/(app)/features/landing-pages/lib/coverage';
import type { LandingRegionType } from '@/app/(app)/features/landing-pages/lib/types';
import { createLogger } from '@/lib/logger';
import { getPayloadSingleton } from '@/payload/getPayloadSingleton';

import { type SqlExecutor, landingDb, withTenantLock } from './landingPagesDb';

const log = createLogger('landing-pages-coverage');

/**
 * Stores each live page's coverage decision (docs/landing-pages.md,
 * "Coverage"): `visibility`, `coverage_target_id`, `coverage_hops`. Run
 * after counts change (warm-up), pages change (Apply changes) and the
 * minimums change (Resource Directory save). Changed rows get a new
 * `updated_at`, which moves the cache version, so the public pages follow
 * within a minute; except after the nightly count, which keeps the caches
 * (`touch: false`).
 */

/** The tenant's saved minimums. */
export async function readCoverageSettings(
  tenantId: string,
): Promise<CoverageSettings> {
  const payload = await getPayloadSingleton();
  const { docs } = await payload.find({
    collection: 'resource-directories',
    where: { tenant: { equals: tenantId } },
    limit: 1,
    depth: 0,
    pagination: false,
    select: { landingPages: true },
  });
  return coverageSettings(docs[0]?.landingPages);
}

export type CoverageRow = {
  id: number;
  topicId: number;
  regionId: string;
  regionType: LandingRegionType;
  regionState: string;
  countyId: string | null;
  resultCount: number | null;
};

/** The tenant's live pages, as coverage reads them. */
export async function readCoverageRows(
  tenantId: string,
  /** The lock's transaction, when called under it. */
  exec?: SqlExecutor,
): Promise<
  (CoverageRow & {
    visibility: CoverageVisibility;
    targetId: number | null;
    hops: number | null;
  })[]
> {
  const db = exec ?? landingDb(await getPayloadSingleton());
  const { rows } = await db.execute(sql`
    SELECT
      id,
      topic_id,
      region_id,
      region_type,
      region_state,
      county_id,
      result_count,
      visibility,
      coverage_target_id,
      coverage_hops
    FROM
      lp_pages
    WHERE
      tenant_id = ${tenantId}
      AND status = 'live'
  `);
  return rows.map((row) => ({
    id: Number(row.id),
    topicId: Number(row.topic_id),
    regionId: String(row.region_id),
    regionType: row.region_type as LandingRegionType,
    regionState: String(row.region_state),
    countyId: (row.county_id as string | null) ?? null,
    resultCount: row.result_count === null ? null : Number(row.result_count),
    visibility: (row.visibility as CoverageVisibility) ?? 'listed',
    targetId: row.coverage_target_id ? Number(row.coverage_target_id) : null,
    hops: row.coverage_hops === null ? null : Number(row.coverage_hops),
  }));
}

/** Decisions for the rows, keyed by page id. */
export const coverageOf = (
  rows: readonly CoverageRow[],
  settings: CoverageSettings,
) =>
  planCoverage(
    rows.map((row) => ({ ...row, key: row.id })),
    settings,
  );

/**
 * Recomputes and stores the tenant's coverage decisions; returns how many
 * pages changed. `settings` when the caller has them (a save not committed
 * yet), else the saved ones. `touch: false` (the nightly count) leaves
 * `updated_at` alone, so the cache version does not move and the tenant's
 * cached pages and sitemaps are kept: the new decisions reach them when
 * those entries expire (a day at most) or at the next real change.
 */
export async function updateLandingCoverage(
  tenantId: string,
  settings?: CoverageSettings,
  { touch = true }: { touch?: boolean } = {},
): Promise<number> {
  const payload = await getPayloadSingleton();
  const minimums = settings ?? (await readCoverageSettings(tenantId));
  // Not while Apply changes writes the tenant's pages.
  const changed = await withTenantLock(payload, tenantId, async (tx) => {
    const rows = await readCoverageRows(tenantId, tx);
    const decisions = coverageOf(rows, minimums);
    const changes = rows.flatMap((row) => {
      const decision = decisions.get(row.id)!;
      const hops = decision.target ? decision.hops : null;
      return decision.visibility === row.visibility &&
        decision.target === row.targetId &&
        hops === row.hops
        ? []
        : [{ id: row.id, ...decision, hops }];
    });
    for (let i = 0; i < changes.length; i += 500) {
      const batch = changes.slice(i, i + 500);
      await tx.execute(sql`
        UPDATE lp_pages AS p
        SET
          visibility = v.visibility::enum_lp_pages_visibility,
          coverage_target_id = v.target,
          coverage_hops = v.hops,
          updated_at = ${touch ? sql`clock_timestamp()` : sql`p.updated_at`}
        FROM
          (
            VALUES
              ${sql.join(
                batch.map(
                  (change) => sql`
                    (
                      ${change.id}::INTEGER,
                      ${change.visibility}::TEXT,
                      ${change.target}::INTEGER,
                      ${change.hops}::INTEGER
                    )
                  `,
                ),
                sql`, `,
              )}
          ) AS v (id, visibility, target, hops)
        WHERE
          p.id = v.id
          AND p.tenant_id = ${tenantId}
      `);
    }
    return changes.length;
  });
  if (changed > 0) {
    log.info(
      { event: 'landing_pages_coverage', tenantId, changed, ...minimums },
      'Landing page coverage updated',
    );
  }
  return changed;
}
