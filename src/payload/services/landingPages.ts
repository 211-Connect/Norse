import { sql } from '@payloadcms/db-postgres';
import type { Payload, Where } from 'payload';

import { landingAreas } from '@/app/(app)/features/landing-pages/lib/areas';
import {
  type LandingStore,
  type PageRow,
  resolveLandingPath,
} from '@/app/(app)/features/landing-pages/lib/resolve';
import {
  type LandingSearchMap,
  buildLandingSearchMap,
} from '@/app/(app)/features/landing-pages/lib/searchMap';
import type {
  LandingCopy,
  LandingLink,
  LandingPageView,
  LandingRegion,
  LandingResolution,
  LandingSitemap,
  LandingTopicSlugs,
} from '@/app/(app)/features/landing-pages/lib/types';
import { getPayloadSingleton } from '@/payload/getPayloadSingleton';
import { defaultLocale } from '@/payload/i18n/locales';
import type { LandingPage, LandingPageTopic } from '@/payload/payload-types';
import { relationId } from '@/payload/utilities/relationId';
import {
  ONE_DAY,
  ONE_MINUTE,
  stableHash,
  withCache,
} from '@/utilities/withCache';

import { landingDb } from './landingPagesDb';

/**
 * The CMS side of landing pages (docs/landing-pages.md): reads the
 * `landing-page-*` collections for one tenant. The public app reaches it
 * through `@/lib/cms/landing-pages`. Every query is scoped to the tenant.
 */

type Localized<T> = Partial<Record<string, T>> | T | null | undefined;

/** A field read with `locale: 'all'` comes back as `{ en: …, es: … }`. */
function pick<T>(value: Localized<T>, locale: string): T | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'object' && !Array.isArray(value)) {
    return (value as Partial<Record<string, T>>)[locale] ?? undefined;
  }
  return value as T;
}

function pickCopy(
  copy: Record<string, Localized<string>> | null | undefined,
  locale: string,
): LandingCopy {
  return {
    title: pick(copy?.title, locale) || null,
    description: pick(copy?.description, locale) || null,
    h1: pick(copy?.h1, locale) || null,
    intro: pick(copy?.intro, locale) || null,
  };
}

function regionOf(
  page: Pick<
    LandingPage,
    'regionId' | 'regionType' | 'regionName' | 'regionState' | 'countyId'
  >,
): LandingRegion {
  return {
    id: page.regionId,
    type: page.regionType,
    name: page.regionName,
    state: page.regionState,
    countyId: page.countyId ?? null,
  };
}

/** The page columns `regionOf` reads. */
const REGION_SELECT = {
  regionId: true,
  regionType: true,
  regionName: true,
  regionState: true,
  countyId: true,
} as const;

class PayloadLandingStore implements LandingStore {
  constructor(
    private readonly payload: Payload,
    private readonly tenantId: string,
  ) {}

  private where(extra: Where): Where {
    return { and: [{ tenant: { equals: this.tenantId } }, extra] };
  }

  async findSlug(locale: string, path: string) {
    const { docs } = await this.payload.find({
      collection: 'landing-page-slugs',
      where: this.where({
        locale: { equals: locale },
        path: { equals: path },
      }),
      limit: 1,
      depth: 0,
      pagination: false,
    });
    const row = docs[0];
    if (!row) return null;
    return {
      pageId: relationId(row.page)!,
      locale: row.locale,
      path: row.path,
      current: Boolean(row.current),
    };
  }

  async findSlugElsewhere(locale: string, path: string) {
    const { docs } = await this.payload.find({
      collection: 'landing-page-slugs',
      where: this.where({
        locale: { not_equals: locale },
        path: { equals: path },
      }),
      sort: '-current',
      limit: 1,
      depth: 0,
      pagination: false,
      select: { page: true, locale: true, path: true, current: true },
    });
    const row = docs[0];
    if (!row) return null;
    return {
      pageId: relationId(row.page)!,
      locale: row.locale,
      path: row.path,
      current: Boolean(row.current),
    };
  }

  /** One read per page and resolution: `findPage` and `view` share it. */
  private readonly pages = new Map<string, Promise<LandingPage | null>>();

  private page(id: string): Promise<LandingPage | null> {
    let pending = this.pages.get(id);
    if (!pending) {
      pending = this.readPage(id);
      this.pages.set(id, pending);
    }
    return pending;
  }

  private async readPage(id: string): Promise<LandingPage | null> {
    const { docs } = await this.payload.find({
      collection: 'landing-pages',
      where: this.where({ id: { equals: Number(id) } }),
      limit: 1,
      depth: 0,
      locale: 'all',
      pagination: false,
    });
    return docs[0] ?? null;
  }

  async findPage(id: string): Promise<PageRow | null> {
    const page = await this.page(id);
    if (!page) return null;
    const redirectPage = relationId(page.redirect?.page);
    const target = relationId(page.coverageTarget);
    return {
      id: String(page.id),
      status: page.status,
      redirectPageId: redirectPage,
      redirectPath: page.redirect?.path ?? null,
      coverage:
        page.visibility === 'redirect' && target
          ? {
              targetId: target,
              hops: page.coverageHops ?? 1,
              resultCount: page.resultCount ?? null,
              region: regionOf(page),
            }
          : null,
    };
  }

  async currentPath(pageId: string, locale: string) {
    const paths = await this.currentPaths([pageId], locale);
    return paths.get(pageId) ?? null;
  }

  /** Page id → current path in one locale. */
  private async currentPaths(
    pageIds: readonly string[],
    locale: string,
  ): Promise<Map<string, string>> {
    if (pageIds.length === 0) return new Map();
    const { docs } = await this.payload.find({
      collection: 'landing-page-slugs',
      where: this.where({
        page: { in: pageIds.map(Number) },
        locale: { equals: locale },
        current: { equals: true },
      }),
      depth: 0,
      pagination: false,
      select: { page: true, path: true },
    });
    return new Map(docs.map((row) => [relationId(row.page)!, row.path]));
  }

  /**
   * The topic's live pages in `state` and its live state pages elsewhere,
   * as links in a locale. The same for every page of that topic and state,
   * so it is cached once for them all (Redis and memory, keyed on the
   * landing-pages version like the resolved pages): a crawler walking a
   * state's pages reads it once instead of once per page.
   */
  private async nearby(
    topicId: number,
    state: string,
    locale: string,
  ): Promise<LandingLink[]> {
    const version = await cachedLandingPagesVersion(this.tenantId);
    return (
      (await withCache(
        `landing_nearby:${this.tenantId}:${locale}:${stableHash({ version, topicId, state })}`,
        () => this.readNearby(topicId, state, locale),
        { redis: true, memory: true, ttl: ONE_DAY },
      )) ?? []
    );
  }

  /** `nearby` uncached: two queries, whatever the page's level. */
  private async readNearby(
    topicId: number,
    state: string,
    locale: string,
  ): Promise<LandingLink[]> {
    const { docs } = await this.payload.find({
      collection: 'landing-pages',
      where: this.where({
        and: [
          { topic: { equals: topicId } },
          { status: { equals: 'live' } },
          {
            or: [
              { regionState: { equals: state } },
              { regionType: { equals: 'state' } },
            ],
          },
        ],
      }),
      depth: 0,
      pagination: false,
      select: { ...REGION_SELECT, visibility: true },
    });
    const paths = await this.currentPaths(
      docs.map((doc) => String(doc.id)),
      locale,
    );
    return docs.flatMap((doc) => {
      const path = paths.get(String(doc.id));
      return path
        ? [
            {
              path,
              region: regionOf(doc),
              listed: (doc.visibility ?? 'listed') === 'listed',
            },
          ]
        : [];
    });
  }

  async view(pageId: string, locale: string): Promise<LandingPageView | null> {
    const page = await this.page(pageId);
    if (!page || page.status !== 'live') return null;
    const topicId = Number(relationId(page.topic));
    if (!topicId) return null;

    const region = regionOf(page);
    // Independent reads, in parallel.
    const [topic, { docs: slugRows }, nearby] = await Promise.all([
      this.payload.findByID({
        collection: 'landing-page-topics',
        id: topicId,
        depth: 0,
        locale: 'all',
        // A trashed topic's pages stay live until Apply changes retires them.
        trash: true,
      }),
      this.payload.find({
        collection: 'landing-page-slugs',
        where: this.where({
          page: { equals: page.id },
          current: { equals: true },
        }),
        depth: 0,
        pagination: false,
        select: { locale: true, path: true },
      }),
      this.nearby(topicId, region.state, locale),
    ]);

    const alternates: Record<string, string> = Object.fromEntries(
      slugRows.map((row) => [row.locale, row.path]),
    );
    const path = alternates[locale];
    if (!path) return null;
    const { parents, children, siblings } = landingAreas(region, nearby);

    const name =
      pick(topic.name as Localized<string>, locale) ??
      pick(topic.name as Localized<string>, defaultLocale) ??
      '';
    return {
      id: String(page.id),
      topic: {
        id: String(topic.id),
        name,
        search: {
          queryType: topic.search.queryType,
          query: topic.search.query,
        },
        copy: pickCopy(topic.copy as Record<string, Localized<string>>, locale),
      },
      region,
      // A redirected page is never viewed: resolution redirects it.
      visibility: page.visibility === 'noindex' ? 'noindex' : 'listed',
      path,
      alternates,
      parents,
      children,
      siblings,
    };
  }
}

/** What a landing-page path answers for a tenant and locale. */
export async function resolveLandingPage(
  tenantId: string,
  locale: string,
  path: string,
): Promise<LandingResolution> {
  const payload = await getPayloadSingleton();
  return resolveLandingPath(
    new PayloadLandingStore(payload, tenantId),
    locale,
    path,
  );
}

/**
 * Every listed live page with its current path per locale, for the
 * sitemaps and the hub: pages coverage hides are left out.
 */
export async function listLandingSitemap(
  tenantId: string,
): Promise<LandingSitemap> {
  const payload = await getPayloadSingleton();
  const tenant: Where = { tenant: { equals: tenantId } };

  const [{ docs: pages }, { docs: slugs }, { docs: topics }] =
    await Promise.all([
      payload.find({
        collection: 'landing-pages',
        where: {
          and: [
            tenant,
            { status: { equals: 'live' } },
            { visibility: { equals: 'listed' } },
          ],
        },
        depth: 0,
        pagination: false,
        sort: 'regionName',
        select: { ...REGION_SELECT, topic: true, updatedAt: true },
      }),
      payload.find({
        collection: 'landing-page-slugs',
        where: { and: [tenant, { current: { equals: true } }] },
        depth: 0,
        pagination: false,
        select: { page: true, locale: true, path: true, updatedAt: true },
      }),
      payload.find({
        collection: 'landing-page-topics',
        where: tenant,
        depth: 0,
        locale: 'all',
        pagination: false,
        trash: true,
        select: { name: true },
      }),
    ]);

  const pathsByPage = new Map<string, Record<string, string>>();
  const slugUpdated = new Map<string, string>();
  for (const row of slugs) {
    const pageId = relationId(row.page)!;
    const paths = pathsByPage.get(pageId) ?? {};
    paths[row.locale] = row.path;
    pathsByPage.set(pageId, paths);
    const previous = slugUpdated.get(pageId);
    if (!previous || row.updatedAt > previous) {
      slugUpdated.set(pageId, row.updatedAt);
    }
  }

  return {
    topics: Object.fromEntries(
      topics.map((topic: LandingPageTopic) => [
        String(topic.id),
        (typeof topic.name === 'object' && topic.name !== null
          ? topic.name
          : { [defaultLocale]: topic.name }) as Record<string, string>,
      ]),
    ),
    entries: pages.flatMap((page) => {
      const id = String(page.id);
      const paths = pathsByPage.get(id);
      if (!paths) return [];
      const slugDate = slugUpdated.get(id) ?? page.updatedAt;
      return [
        {
          id,
          topicId: relationId(page.topic)!,
          region: regionOf(page),
          paths,
          lastModified: slugDate > page.updatedAt ? slugDate : page.updatedAt,
        },
      ];
    }),
  };
}

/**
 * Locale → every topic slug any of the tenant's addresses ever had (current
 * and old) → its topic. The public app answers 404 for any other first
 * segment without looking the path up, so made-up paths cost no lookup and
 * no cache entry; the hub sends an old slug to the topic's current one.
 */
export async function listLandingTopicSlugs(
  tenantId: string,
): Promise<LandingTopicSlugs> {
  const payload = await getPayloadSingleton();
  const { rows } = await landingDb(payload).execute(sql`
    SELECT DISTINCT
      s.locale,
      split_part(s.path, '/', 1) AS topic,
      p.topic_id
    FROM
      lp_slugs s
      JOIN lp_pages p ON p.id = s.page_id
    WHERE
      s.tenant_id = ${tenantId}
  `);
  const slugs: LandingTopicSlugs = {};
  for (const row of rows) {
    (slugs[String(row.locale)] ??= {})[String(row.topic)] = String(
      row.topic_id,
    );
  }
  return slugs;
}

/**
 * What a `/search` page needs to find its landing page and topic name
 * (`lib/searchMap.ts`): two queries, narrow columns.
 */
export async function getLandingSearchMap(
  tenantId: string,
  locale: string,
): Promise<LandingSearchMap> {
  const payload = await getPayloadSingleton();
  const [{ docs: topics }, { rows }] = await Promise.all([
    payload.find({
      collection: 'landing-page-topics',
      where: { tenant: { equals: tenantId } },
      sort: 'id',
      depth: 0,
      locale: 'all',
      pagination: false,
      select: { name: true, search: true },
    }),
    landingDb(payload).execute(sql`
      SELECT
        p.topic_id,
        p.region_id,
        p.region_type,
        p.region_name,
        p.region_state,
        p.place_slug,
        p.visibility = 'listed' AS listed,
        s.path
      FROM
        lp_pages p
        LEFT JOIN lp_slugs s ON s.page_id = p.id
        AND s.locale = ${locale}
        AND s.current
      WHERE
        p.tenant_id = ${tenantId}
        AND p.status = 'live'
      ORDER BY
        p.id
    `),
  ]);
  return buildLandingSearchMap(
    topics.map((topic) => ({
      id: String(topic.id),
      name:
        pick(topic.name as Localized<string>, locale) ??
        pick(topic.name as Localized<string>, defaultLocale) ??
        '',
      search: topic.search,
    })),
    rows.map((row) => ({
      topicId: String(row.topic_id),
      region: {
        id: String(row.region_id),
        type: row.region_type as LandingRegion['type'],
        name: String(row.region_name),
        state: String(row.region_state),
      },
      placeSlug: String(row.place_slug),
      listed: row.listed === true,
      path: row.path === null ? null : String(row.path),
    })),
  );
}

/**
 * `getLandingPagesVersion`, kept in this process's memory for a minute like
 * the public app's copy (`getLandingVersion`).
 */
async function cachedLandingPagesVersion(tenantId: string): Promise<string> {
  return (
    (await withCache(
      `landing_version:${tenantId}`,
      () => getLandingPagesVersion(tenantId),
      { redis: false, memory: true, ttl: ONE_MINUTE },
    )) ?? 'unknown'
  );
}

/**
 * Changes whenever a topic, page or address of the tenant changes: the
 * latest `updatedAt` among them. Caches of resolved pages and sitemaps
 * include it in their keys.
 */
export async function getLandingPagesVersion(
  tenantId: string,
): Promise<string> {
  const payload = await getPayloadSingleton();
  const latest = await Promise.all(
    (
      ['landing-page-topics', 'landing-pages', 'landing-page-slugs'] as const
    ).map(async (collection) => {
      const { docs } = await payload.find({
        collection,
        where: { tenant: { equals: tenantId } },
        sort: '-updatedAt',
        limit: 1,
        depth: 0,
        pagination: false,
        select: { updatedAt: true },
        // Moving a topic to the trash is a change too.
        trash: true,
      });
      return docs[0]?.updatedAt ?? '';
    }),
  );
  return latest.sort().at(-1) || 'empty';
}
