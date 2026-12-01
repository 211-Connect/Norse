import { sql } from '@payloadcms/db-postgres';

import {
  type CoverageSettings,
  type CoverageVisibility,
  coverageSettings,
  planCoverage,
} from '@/app/(app)/features/landing-pages/lib/coverage';
import type { PlannedPage } from '@/app/(app)/features/landing-pages/lib/plan';
import type {
  LandingRegion,
  LandingRegionType,
} from '@/app/(app)/features/landing-pages/lib/types';
import { createLogger } from '@/lib/logger';
import { getPayloadSingleton } from '@/payload/getPayloadSingleton';
import { mapWithLimit } from '@/utilities/mapWithLimit';

import { landingDb, lockTenant } from './landingPagesDb';
import {
  WARMUP_CONCURRENCY,
  countLandingSearch,
  landingSearchContext,
} from './landingPagesWarmup';

const log = createLogger('landing-pages-coverage');

/**
 * Stores each live page's coverage decision (docs/landing-pages.md,
 * "Coverage"): `visibility`, `coverage_target_id`, `coverage_hops`. Run
 * after counts change (warm-up), pages change (Apply changes) and the
 * minimums change (Resource Directory save). Changed rows get a new
 * `updated_at`, which moves the cache version, so the public pages follow
 * within a minute.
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
export async function readCoverageRows(tenantId: string): Promise<
  (CoverageRow & {
    visibility: CoverageVisibility;
    targetId: number | null;
    hops: number | null;
  })[]
> {
  const payload = await getPayloadSingleton();
  const { rows } = await landingDb(payload).execute(sql`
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
 * yet), else the saved ones.
 */
export async function updateLandingCoverage(
  tenantId: string,
  settings?: CoverageSettings,
): Promise<number> {
  const payload = await getPayloadSingleton();
  const minimums = settings ?? (await readCoverageSettings(tenantId));
  const changed = await landingDb(payload).transaction(async (tx) => {
    // Not while Apply changes writes the tenant's pages.
    await lockTenant(tx, tenantId);
    const rows = await readCoverageRows(tenantId);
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
          updated_at = clock_timestamp()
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

/** New pages the Apply changes preview counts, at most. */
export const PREVIEW_COUNT_LIMIT = 500;

/** A topic × region pair the preview counts. */
export type PreviewPair = {
  key: string;
  topicId: number;
  label: string;
  region: LandingRegion;
};

/**
 * What the preview's coverage table needs (docs/landing-pages.md,
 * "Coverage"): the first new pages, the existing live pages that are their
 * bigger areas (with counts), and the minimums, so the browser can mark
 * each new page as it gets counted.
 */
export async function previewCoverage(
  tenantId: string,
  creates: readonly PlannedPage[],
): Promise<{
  pairs: PreviewPair[];
  parents: CoverageRow[];
  settings: CoverageSettings;
}> {
  const pairs = creates.slice(0, PREVIEW_COUNT_LIMIT).map((page) => ({
    key: page.key,
    topicId: page.topicId,
    label: page.label,
    region: {
      id: page.region.id,
      type: page.region.type,
      name: page.region.name,
      state: page.region.state,
      countyId: page.region.countyId ?? null,
    },
  }));
  const wanted = new Set(
    pairs.flatMap(({ topicId, region }) =>
      [region.countyId, `state:${region.state}`]
        .filter(Boolean)
        .map((id) => `${topicId}|${id}`),
    ),
  );
  const [rows, settings] = await Promise.all([
    readCoverageRows(tenantId),
    readCoverageSettings(tenantId),
  ]);
  const parents = rows
    .filter((row) => wanted.has(`${row.topicId}|${row.regionId}`))
    .map(
      ({
        id,
        topicId,
        regionId,
        regionType,
        regionState,
        countyId,
        resultCount,
      }) => ({
        id,
        topicId,
        regionId,
        regionType,
        regionState,
        countyId,
        resultCount,
      }),
    );
  return { pairs, parents, settings };
}

/**
 * Result counts of new pages before they exist, as their pages would count
 * (`countLandingSearch`, cached on the key the page and the warm-up read,
 * so Apply changes' warm-up reuses them). Null for a pair whose search
 * failed or whose topic is not the tenant's.
 */
export async function countPreviewPairs(
  tenantId: string,
  pairs: readonly Pick<PreviewPair, 'key' | 'topicId' | 'region'>[],
): Promise<Record<string, number | null>> {
  const payload = await getPayloadSingleton();
  const context = await landingSearchContext(tenantId);
  const counts: Record<string, number | null> = Object.fromEntries(
    pairs.map((pair) => [pair.key, null]),
  );
  if (!context) return counts;
  const { docs: topics } = await payload.find({
    collection: 'landing-page-topics',
    where: {
      and: [
        { tenant: { equals: tenantId } },
        { id: { in: [...new Set(pairs.map((pair) => pair.topicId))] } },
      ],
    },
    locale: context.locale as never,
    depth: 0,
    pagination: false,
  });
  const topicsById = new Map(topics.map((topic) => [topic.id, topic]));
  await mapWithLimit(pairs, WARMUP_CONCURRENCY, async (pair) => {
    const topic = topicsById.get(pair.topicId);
    if (!topic) return;
    try {
      counts[pair.key] = await countLandingSearch(context, topic, pair.region);
    } catch (err) {
      log.warn(
        { err, tenantId, key: pair.key },
        'Counting a new landing page failed',
      );
    }
  });
  return counts;
}
