import type { Where } from 'payload';

import {
  buildAreaLookup,
  type StateRegionLike,
} from '@/app/(app)/features/guides/lib/ready-made';
import type {
  GuideAreaLookup,
  GuideReadyMadeCheck,
} from '@/app/(app)/features/guides/lib/types';
import {
  guidePlaces,
  guidePreviewBody,
  resolveGuide,
} from '@/app/(app)/features/guides/server/resolve-guide';
import { createLogger } from '@/lib/logger';
import { getPayloadSingleton } from '@/payload/getPayloadSingleton';
import {
  getGuides,
  getGuideTemplateForPreview,
} from '@/payload/services/guides';
import { getStateRegions } from '@/payload/services/stateRegions';
import { mapWithLimit } from '@/utilities/mapWithLimit';
import { ONE_DAY, ONE_HOUR, withCache } from '@/utilities/withCache';

import {
  CHECK_READY_MADE_GUIDES_TASK,
  GUIDES_QUEUE,
} from './guidesReadyMadeTask';

const log = createLogger('guides-ready-made');

/**
 * Guides made at once. Each runs every source of the guide as a search on
 * Norse-API, which serves visitors too.
 */
const READY_MADE_CONCURRENCY = 3;

/** Outlives a missed night; the next run replaces it. */
const READY_TTL = 3 * ONE_DAY;

/**
 * Made ready-made guides stay until after the next nightly run, so a
 * ready-made download in the default locale never waits for the search.
 */
const READY_CONTENT_TTL = 26 * ONE_HOUR;

export type ReadyMadeSummary = {
  tenants: number;
  /** Guide × area pairs checked. */
  pairs: number;
  /** Pairs with at least one place. */
  ready: number;
  failed: number;
};

/** The stored ready-made areas, without the region picker's bookkeeping. */
function readyMadeAreaIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((region) => (region as { id?: unknown })?.id)
    .filter((id): id is string => typeof id === 'string');
}

/** Writes a value only this job produces (the app never fills these keys). */
async function store(
  key: `guide_ready:${string}` | `guide_area_lookup:${string}`,
  value: GuideReadyMadeCheck | GuideAreaLookup,
) {
  await withCache(key, async () => value, {
    redis: true,
    memory: false,
    ttl: READY_TTL,
    refresh: true,
  });
}

/**
 * Checks one tenant's ready-made guides (docs/guides.md, "Ready-made
 * guides"): makes each published guide for each of its ready-made areas in
 * the tenant's default locale, keeping the made guide cached
 * (`guide_content`, 26 h) and storing which pairs have places
 * (`guide_ready:<tenant>`). Then stores the area lookup for the tenant's
 * states (`guide_area_lookup:<tenant>`). A failing pair keeps its last
 * result; a failing state is left out of the lookup.
 */
export async function checkTenantReadyMadeGuides(
  tenantId: string,
  /** After a save: reuse made guides, search only new or expired pairs. */
  cached = false,
): Promise<Omit<ReadyMadeSummary, 'tenants'>> {
  const payload = await getPayloadSingleton();
  const summary = { pairs: 0, ready: 0, failed: 0 };

  const tenant = await payload.findByID({
    collection: 'tenants',
    id: tenantId,
    depth: 0,
  });
  const locale = tenant.defaultLocale ?? 'en';
  const data = await getGuides(tenantId, locale);
  const listed = new Map(data.areas.map((area) => [area.id, area]));

  const { docs } = data.guides.length
    ? await payload.find({
        collection: 'guide-templates',
        where: {
          and: [
            { tenant: { equals: tenantId } },
            { status: { equals: 'published' } },
          ],
        },
        depth: 0,
        pagination: false,
        select: { readyMadeAreas: true },
      })
    : { docs: [] };

  const previous = await withCache<GuideReadyMadeCheck | null>(
    `guide_ready:${tenantId}`,
    async () => null,
    { redis: true, redisWrite: false, memory: false },
  );
  const previousPlaces = new Map(
    (previous?.items ?? []).map((item) => [
      `${item.guideId}|${item.areaId}`,
      item.places,
    ]),
  );

  const pairs: { guideId: number; areaId: string }[] = [];
  for (const doc of docs) {
    for (const areaId of new Set(readyMadeAreaIds(doc.readyMadeAreas))) {
      const area = listed.get(areaId);
      // Only counties and cities still in the tenant's area list.
      if (area && area.type !== 'state')
        pairs.push({ guideId: doc.id, areaId });
    }
  }
  summary.pairs = pairs.length;

  const items: GuideReadyMadeCheck['items'] = [];
  const templates = new Map<
    number,
    ReturnType<typeof getGuideTemplateForPreview>
  >();
  const templateOf = (id: number) => {
    if (!templates.has(id)) {
      templates.set(id, getGuideTemplateForPreview(tenantId, id, locale));
    }
    return templates.get(id)!;
  };

  await mapWithLimit(pairs, READY_MADE_CONCURRENCY, async (pair) => {
    try {
      const template = await templateOf(pair.guideId);
      const body = template
        ? guidePreviewBody(template, listed.get(pair.areaId)!)
        : null;
      if (!body) return;
      const guide = await resolveGuide(tenantId, locale, body, {
        ttl: READY_CONTENT_TTL,
        refresh: !cached,
      });
      if (!guide) throw new Error('Norse-API returned no guide');
      const places = guidePlaces(guide);
      if (places > 0) {
        items.push({ ...pair, places });
        summary.ready++;
      }
    } catch (err) {
      summary.failed++;
      const places = previousPlaces.get(`${pair.guideId}|${pair.areaId}`);
      if (places) items.push({ ...pair, places });
      log.warn(
        { err, tenantId, ...pair },
        'Ready-made guide check failed; kept its last result',
      );
    }
  });

  await store(`guide_ready:${tenantId}`, {
    checkedAt: new Date().toISOString(),
    locale,
    items,
  });

  const states = [...new Set(data.areas.map((area) => area.state))].filter(
    Boolean,
  );
  const regions: StateRegionLike[] = [];
  for (const state of states) {
    try {
      regions.push(...(await getStateRegions(state, tenantId)));
    } catch (err) {
      log.warn(
        { err, tenantId, state },
        'State regions failed; area lookup without them',
      );
    }
  }
  await store(
    `guide_area_lookup:${tenantId}`,
    buildAreaLookup(data.areas, regions),
  );

  log.info(
    { tenantId, locale, cached, ...summary },
    'Ready-made guides checked',
  );
  return summary;
}

/** Every tenant with guides on, or the one given. */
export async function checkReadyMadeGuides(
  tenantId?: string | null,
  cached = false,
): Promise<ReadyMadeSummary> {
  const payload = await getPayloadSingleton();
  let tenantIds: string[];
  if (tenantId) {
    tenantIds = [tenantId];
  } else {
    const { docs } = await payload.find({
      collection: 'resource-directories',
      where: { 'featureFlags.enableGuides': { equals: true } },
      depth: 0,
      pagination: false,
      select: { tenant: true },
    });
    tenantIds = [
      ...new Set(
        docs
          .map(({ tenant }) =>
            typeof tenant === 'object' && tenant !== null ? tenant.id : tenant,
          )
          .filter((id): id is string => typeof id === 'string'),
      ),
    ];
  }

  const total: ReadyMadeSummary = { tenants: 0, pairs: 0, ready: 0, failed: 0 };
  for (const id of tenantIds) {
    try {
      const summary = await checkTenantReadyMadeGuides(id, cached);
      total.tenants++;
      total.pairs += summary.pairs;
      total.ready += summary.ready;
      total.failed += summary.failed;
    } catch (err) {
      log.error(
        { err, tenantId: id },
        'Ready-made guides check failed for tenant',
      );
    }
  }
  return total;
}

/** A tenant's own check, waiting or running. */
const tenantChecks = (tenantId: string): Where => ({
  and: [
    { taskSlug: { equals: CHECK_READY_MADE_GUIDES_TASK } },
    { 'input.tenantId': { equals: tenantId } },
    { completedAt: { exists: false } },
    { hasError: { not_equals: true } },
    { processing: { equals: false } },
  ],
});

/**
 * After a guide template or Resource Directory save: queues a check of the
 * tenant that reuses made guides, unless one is already waiting. Never
 * blocks or fails the save.
 */
export async function queueReadyMadeCheck(tenantId: string): Promise<void> {
  try {
    const payload = await getPayloadSingleton();
    const { totalDocs } = await payload.count({
      collection: 'payload-jobs',
      where: tenantChecks(tenantId),
    });
    if (totalDocs > 0) return;
    await payload.jobs.queue({
      task: CHECK_READY_MADE_GUIDES_TASK as 'checkReadyMadeGuides',
      input: { tenantId, cached: true },
      queue: GUIDES_QUEUE,
    });
  } catch (err) {
    log.error({ err, tenantId }, 'Could not queue the ready-made guides check');
  }
}
