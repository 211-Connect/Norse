import { sql } from '@payloadcms/db-postgres';
import type { Payload, Where } from 'payload';

import {
  type ExistingPage,
  type ExistingSlug,
  type GenerationPlan,
  type PageRef,
  type PlanSummary,
  type PlanTopic,
  type SelectedRegion,
  planGeneration,
  regionLabel,
  topicAddressPlan,
} from '@/app/(app)/features/landing-pages/lib/plan';
import { buildSearchUrl } from '@/app/(app)/features/search/utils/buildSearchUrl';
import { createLogger } from '@/lib/logger';
import { getPayloadSingleton } from '@/payload/getPayloadSingleton';

import { updateLandingCoverage } from './landingPagesCoverage';
import { type SqlExecutor, landingDb, withTenantLock } from './landingPagesDb';

export { landingDb } from './landingPagesDb';

const log = createLogger('landing-pages-generation');

/**
 * Applies the landing-page generation plan (`lib/plan.ts`) for one tenant:
 * reads the Resource Directory's selection, the topics and the existing
 * rows, and writes the diff in one transaction. Generated rows are written
 * with SQL in bulk (a state can mean 100k addresses), so they have no
 * Payload version until someone edits them. docs/landing-pages.md.
 */

export const GENERATE_LANDING_PAGES_TASK = 'generateLandingPages';

const db = landingDb;

const CHUNK = 500;

/**
 * Written rows' `updated_at`. Not `now()`, the transaction's start: that is
 * before the lock wait and the write, so a Payload edit committed meanwhile
 * could carry a later time and hide this run from the cache version
 * (`getLandingPagesVersion`).
 */
const WRITE_TIME = sql`clock_timestamp()`;
const chunks = <T>(items: readonly T[]) =>
  Array.from({ length: Math.ceil(items.length / CHUNK) }, (_, i) =>
    items.slice(i * CHUNK, (i + 1) * CHUNK),
  );

export class LandingGenerationError extends Error {}

type Localized = Partial<Record<string, string | null>>;
const asLocalized = (value: unknown): Localized =>
  value && typeof value === 'object' ? (value as Localized) : {};

/**
 * The tenant, its Resource Directory and its topics: read before the tenant
 * lock, on the pool, because only the lock's own connection may be used
 * while it is held (see `withTenantLock`).
 */
async function loadDocs(payload: Payload, tenantId: string) {
  // Independent reads, in parallel.
  const [tenant, { docs: directories }, { docs: topicDocs }] =
    await Promise.all([
      payload.findByID({ collection: 'tenants', id: tenantId, depth: 0 }),
      payload.find({
        collection: 'resource-directories',
        where: { tenant: { equals: tenantId } },
        limit: 1,
        depth: 0,
        pagination: false,
      }),
      payload.find({
        collection: 'landing-page-topics',
        where: { tenant: { equals: tenantId } },
        locale: 'all',
        depth: 0,
        pagination: false,
        // Trashed topics retire their pages and still give the redirect search.
        trash: true,
      }),
    ]);
  const directory = directories[0];
  if (!directory?.featureFlags?.enableLandingPages) {
    throw new LandingGenerationError(
      'Landing pages are not enabled for this Resource Directory.',
    );
  }
  return { tenant, directory, topicDocs };
}

/**
 * The tenant's page and address rows, on `exec`: the lock's transaction
 * when writing, so the plan sees what the previous writer committed.
 */
async function loadRows(exec: SqlExecutor, tenantId: string) {
  // One after the other: a transaction is one connection.
  const pageRows = await exec.execute(sql`
    SELECT
      id,
      topic_id,
      region_id,
      region_type,
      region_name,
      region_state,
      county_id,
      place_slug,
      status,
      redirect_page_id,
      redirect_path
    FROM
      lp_pages
    WHERE
      tenant_id = ${tenantId}
  `);
  const slugRows = await exec.execute(sql`
    SELECT
      id,
      page_id,
      locale,
      path,
      current
    FROM
      lp_slugs
    WHERE
      tenant_id = ${tenantId}
  `);
  return { pageRows, slugRows };
}

function planInput(
  { tenant, directory, topicDocs }: Awaited<ReturnType<typeof loadDocs>>,
  { pageRows, slugRows }: Awaited<ReturnType<typeof loadRows>>,
) {
  const topics: PlanTopic[] = topicDocs.map((topic) => ({
    id: topic.id,
    trashed: Boolean(topic.deletedAt),
    slugs: asLocalized(topic.slug),
    names: asLocalized(topic.name),
    search: { queryType: topic.search.queryType, query: topic.search.query },
  }));

  const pages: ExistingPage[] = pageRows.rows.map((row) => ({
    id: Number(row.id),
    topicId: Number(row.topic_id),
    regionId: String(row.region_id),
    regionType: row.region_type as ExistingPage['regionType'],
    regionName: String(row.region_name),
    regionState: String(row.region_state),
    countyId: (row.county_id as string | null) ?? null,
    placeSlug: String(row.place_slug),
    status: row.status as ExistingPage['status'],
    redirectPageId: row.redirect_page_id ? Number(row.redirect_page_id) : null,
    redirectPath: (row.redirect_path as string | null) ?? null,
  }));

  const slugs: ExistingSlug[] = slugRows.rows.map((row) => ({
    id: Number(row.id),
    pageId: Number(row.page_id),
    locale: String(row.locale),
    path: String(row.path),
    current: Boolean(row.current),
  }));

  const enabledLocales = (tenant.enabledLocales ?? []) as string[];
  const defaultLocale = tenant.defaultLocale ?? 'en';
  return {
    locales: enabledLocales.includes(defaultLocale)
      ? enabledLocales
      : [defaultLocale, ...enabledLocales],
    defaultLocale,
    regions: (directory.landingPages?.regions ?? []) as SelectedRegion[],
    topics,
    pages,
    slugs,
    searchPath: (topic: PlanTopic, region: SelectedRegion) =>
      buildSearchUrl({
        query: topic.search.query,
        queryType: topic.search.queryType,
        region: region.id,
        location: regionLabel(region),
        searchEngine: 'classic',
      }),
  };
}

/** The diff Apply changes would write, without writing it. */
export async function previewLandingPages(
  tenantId: string,
): Promise<GenerationPlan> {
  const payload = await getPayloadSingleton();
  const docs = await loadDocs(payload, tenantId);
  return planGeneration(planInput(docs, await loadRows(db(payload), tenantId)));
}

async function writePlan(
  tx: SqlExecutor,
  tenantId: string,
  plan: GenerationPlan,
): Promise<void> {
  const created = new Map<string, number>();
  for (const batch of chunks(plan.creates)) {
    const { rows } = await tx.execute(sql`
      INSERT INTO
        lp_pages (
          tenant_id,
          label,
          topic_id,
          status,
          region_id,
          region_type,
          region_name,
          region_state,
          county_id,
          place_slug,
          updated_at,
          created_at
        )
      VALUES
        ${sql.join(
          batch.map(
            (page) => sql`
              (
                ${tenantId},
                ${page.label},
                ${page.topicId},
                'live',
                ${page.region.id},
                ${page.region.type},
                ${page.region.name},
                ${page.region.state},
                ${page.region.countyId ?? null},
                ${page.placeSlug},
                ${WRITE_TIME},
                ${WRITE_TIME}
              )
            `,
          ),
          sql`, `,
        )}
      RETURNING
        id,
        topic_id,
        region_id
    `);
    for (const row of rows) {
      created.set(`${row.topic_id}|${row.region_id}`, Number(row.id));
    }
  }
  const idOf = (ref: PageRef) => {
    const id = 'id' in ref ? ref.id : created.get(ref.key);
    if (id === undefined) throw new Error(`No page for ${JSON.stringify(ref)}`);
    return id;
  };

  // One statement per chunk, not per row: retiring a state can change
  // thousands of rows while the tenant's lock is held.
  for (const batch of chunks(plan.pageUpdates)) {
    await tx.execute(sql`
      UPDATE lp_pages AS p
      SET
        status = v.status::enum_lp_pages_status,
        redirect_page_id = v.redirect_page_id,
        redirect_path = v.redirect_path,
        updated_at = ${WRITE_TIME}
      FROM
        (
          VALUES
            ${sql.join(
              batch.map(
                (change) => sql`
                  (
                    ${change.id}::INTEGER,
                    ${change.status}::TEXT,
                    ${change.redirectPage
                      ? idOf(change.redirectPage)
                      : null}::INTEGER,
                    ${change.redirectPath}::TEXT
                  )
                `,
              ),
              sql`, `,
            )}
        ) AS v (id, status, redirect_page_id, redirect_path)
      WHERE
        p.id = v.id
        AND p.tenant_id = ${tenantId}
    `);
  }

  for (const batch of chunks(plan.slugUpdates)) {
    await tx.execute(sql`
      UPDATE lp_slugs AS s
      SET
        current = v.current,
        page_id = COALESCE(v.page_id, s.page_id),
        updated_at = ${WRITE_TIME}
      FROM
        (
          VALUES
            ${sql.join(
              batch.map(
                (update) => sql`
                  (
                    ${update.id}::INTEGER,
                    ${update.current}::BOOLEAN,
                    ${update.page ? idOf(update.page) : null}::INTEGER
                  )
                `,
              ),
              sql`, `,
            )}
        ) AS v (id, current, page_id)
      WHERE
        s.id = v.id
        AND s.tenant_id = ${tenantId}
    `);
  }

  for (const batch of chunks(plan.slugInserts)) {
    await tx.execute(sql`
      INSERT INTO
        lp_slugs (
          tenant_id,
          locale,
          path,
          current,
          page_id,
          updated_at,
          created_at
        )
      VALUES
        ${sql.join(
          batch.map(
            (slug) => sql`
              (
                ${tenantId},
                ${slug.locale},
                ${slug.path},
                TRUE,
                ${idOf(slug.page)},
                ${WRITE_TIME},
                ${WRITE_TIME}
              )
            `,
          ),
          sql`, `,
        )}
    `);
  }
}

/** Plans and writes the tenant's landing pages; returns what changed. */
export async function generateLandingPages(
  tenantId: string,
): Promise<PlanSummary & { conflictList: string[] }> {
  const payload = await getPayloadSingleton();
  const docs = await loadDocs(payload, tenantId);
  const plan = await withTenantLock(payload, tenantId, async (tx) => {
    const planned = planGeneration(
      planInput(docs, await loadRows(tx, tenantId)),
    );
    await writePlan(tx, tenantId, planned);
    return planned;
  });
  // Revived pages may carry an old decision; new ones start listed.
  await updateLandingCoverage(tenantId);
  log.info(
    { event: 'landing_pages_generated', tenantId, ...plan.summary },
    'Landing pages generated',
  );
  if (plan.conflicts.length > 0) {
    log.warn(
      {
        event: 'landing_pages_conflicts',
        tenantId,
        conflicts: plan.conflicts.slice(0, 50),
      },
      'Landing page addresses skipped',
    );
  }
  return { ...plan.summary, conflictList: plan.conflicts.slice(0, 200) };
}

/**
 * Moves one topic's existing pages to its current slugs in every locale
 * (old URLs redirect), without the rest of Apply changes: run when a slug
 * is saved or translated (docs/landing-pages.md, Topics). Returns the
 * number of moved addresses.
 */
export async function applyTopicAddresses(
  tenantId: string,
  topicId: number,
): Promise<number> {
  const payload = await getPayloadSingleton();
  const docs = await loadDocs(payload, tenantId);
  const plan = await withTenantLock(payload, tenantId, async (tx) => {
    const input = planInput(docs, await loadRows(tx, tenantId));
    const planned = topicAddressPlan(planGeneration(input), input, topicId);
    await writePlan(tx, tenantId, planned);
    return planned;
  });
  if (plan.slugInserts.length === 0 && plan.slugUpdates.length === 0) return 0;
  log.info(
    {
      event: 'landing_topic_addresses_applied',
      tenantId,
      topicId,
      moved: plan.summary.addressChanges,
      inserted: plan.slugInserts.length,
    },
    'Landing topic addresses applied',
  );
  return plan.summary.addressChanges;
}

export type LandingGenerationStatus = {
  /**
   * Payload deletes a job once it succeeds, so a finished run leaves no job:
   * `never` then. The card dates the last run by the newest page write.
   */
  state: 'never' | 'queued' | 'running' | 'failed';
  error?: string | null;
};

/** Apply changes runs of the tenant; a topic's address update is not one. */
const applyJobs = (tenantId: string): Where => ({
  and: [
    { taskSlug: { equals: GENERATE_LANDING_PAGES_TASK } },
    { 'input.tenantId': { equals: tenantId } },
    { 'input.topicId': { exists: false } },
  ],
});

/** The tenant's pending or failed Apply changes run, for the Landing Pages tab. */
export async function getLandingGenerationStatus(
  tenantId: string,
): Promise<LandingGenerationStatus> {
  const payload = await getPayloadSingleton();
  const { docs } = await payload.find({
    collection: 'payload-jobs',
    where: applyJobs(tenantId),
    sort: '-createdAt',
    limit: 1,
    depth: 0,
    pagination: false,
  });
  const job = docs[0];
  // A finished run is normally deleted, but one whose delete did not happen
  // (the process stopped right after it) must not block Apply changes.
  if (!job || (job.completedAt && !job.hasError)) return { state: 'never' };
  if (job.hasError) {
    return { state: 'failed', error: JSON.stringify(job.error ?? null) };
  }
  return { state: job.processing ? 'running' : 'queued' };
}

/**
 * After a run succeeds: its earlier failures are stale, and so are finished
 * runs that were not deleted.
 */
export async function clearFailedGenerations(tenantId: string): Promise<void> {
  const payload = await getPayloadSingleton();
  await payload.delete({
    collection: 'payload-jobs',
    where: {
      and: [
        applyJobs(tenantId),
        {
          or: [
            { hasError: { equals: true } },
            { completedAt: { exists: true } },
          ],
        },
      ],
    },
  });
}
