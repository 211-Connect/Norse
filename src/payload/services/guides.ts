import type { Where } from 'payload';
import type {
  GuideArea,
  GuidesData,
  GuideImage,
  GuideSummary,
  GuideTemplateForPreview,
} from '@/app/(app)/features/guides/lib/types';
import { autoGuideSlug } from '@/app/(app)/features/guides/lib/guide-pages';
import { getPayloadSingleton } from '@/payload/getPayloadSingleton';
import { defaultLocale } from '@/payload/i18n/locales';
import type { GuideTemplate, TenantMedia } from '@/payload/payload-types';

/**
 * Printable guides for the public app (docs/guides.md). Runs in the CMS;
 * the public app reaches it through `@/lib/cms/guides`.
 */

/** At most this many published guides per tenant are shown. */
const MAX_GUIDES = 100;

const AREA_ORDER = { state: 0, county: 1, place: 2 } as const;

/** The stored region picker list, without its bookkeeping (`seen`). */
function toAreas(value: unknown): GuideArea[] {
  if (!Array.isArray(value)) return [];
  return (value as Record<string, unknown>[])
    .filter(
      (region) =>
        typeof region?.id === 'string' &&
        typeof region.name === 'string' &&
        (region.type === 'state' ||
          region.type === 'county' ||
          region.type === 'place'),
    )
    .map((region) => ({
      id: region.id as string,
      type: region.type as GuideArea['type'],
      name: region.name as string,
      state: (region.state as string) ?? '',
      countyId: (region.countyId as string | undefined) ?? null,
    }))
    .sort(
      (a, b) =>
        AREA_ORDER[a.type] - AREA_ORDER[b.type] || a.name.localeCompare(b.name),
    );
}

/** Wider images fill the card; SVGs and smaller ones are icons. */
const GUIDE_ICON_MAX_PX = 256;

function guideImage(image: GuideTemplate['image']): GuideImage | null {
  if (!image || typeof image !== 'object') return null;
  const media = image as TenantMedia;
  if (!media.url) return null;
  const icon =
    media.mimeType === 'image/svg+xml' ||
    (media.width ?? 0) <= GUIDE_ICON_MAX_PX;
  return { url: media.url, icon };
}

/** The tenant's published guides and choosable areas, in `locale`. */
export async function getGuides(
  tenantId: string,
  locale: string,
): Promise<GuidesData> {
  const payload = await getPayloadSingleton();
  const where: Where = {
    and: [
      { tenant: { equals: tenantId } },
      { status: { equals: 'published' } },
    ],
  };
  const [{ docs: directories }, { docs: templates }, { docs: allSlugs }] =
    await Promise.all([
      payload.find({
        collection: 'resource-directories',
        where: { tenant: { equals: tenantId } },
        limit: 1,
        depth: 0,
        pagination: false,
        select: { featureFlags: true, guides: true, landingPages: true },
      }),
      payload.find({
        collection: 'guide-templates',
        where,
        sort: '_order',
        limit: MAX_GUIDES,
        depth: 1,
        locale: locale as never,
        // Texts not translated yet (or emptied) read as English.
        fallbackLocale: defaultLocale as never,
        pagination: false,
      }),
      // Every locale's slugs and the old ones, which redirect to `slug`.
      payload.find({
        collection: 'guide-templates',
        where,
        limit: MAX_GUIDES,
        depth: 0,
        locale: 'all',
        pagination: false,
        select: { slug: true, oldSlugs: true },
      }),
    ]);
  const otherSlugs = new Map(
    allSlugs.map((doc) => {
      const slugs = doc.slug as unknown as Record<string, string | null> | null;
      return [
        doc.id,
        [
          ...Object.values(slugs ?? {}),
          ...((doc.oldSlugs as string[] | null) ?? []),
        ].filter((slug): slug is string => Boolean(slug)),
      ] as const;
    }),
  );
  const directory = directories[0];
  if (!directory?.featureFlags?.enableGuides) {
    return { guides: [], areas: [] };
  }

  const guides: GuideSummary[] = templates.map((template) => {
    // Saved before slugs existed, or a name with no Latin letters: the
    // default locale's slug comes through the fallback.
    const slug =
      template.slug || autoGuideSlug(template.name) || `guide-${template.id}`;
    return {
      id: template.id,
      name: template.name,
      slug,
      aliases: [...new Set(otherSlugs.get(template.id) ?? [])].filter(
        (alias) => alias !== slug,
      ),
      description: template.description ?? '',
      image: guideImage(template.image),
      showOnHome: template.showOnHome ?? false,
      sections: (template.sections ?? []).map((section) => ({
        id: section.id ?? '',
        heading: section.heading,
      })),
    };
  });
  const areas = toAreas(
    directory.guides?.regionSource === 'custom'
      ? directory.guides?.regions
      : directory.landingPages?.regions,
  );
  return { guides, areas };
}

/** A published guide's searches, or null when there is none. */
export async function getGuideTemplateForPreview(
  tenantId: string,
  templateId: number,
  locale: string,
): Promise<GuideTemplateForPreview | null> {
  const payload = await getPayloadSingleton();
  const { docs } = await payload.find({
    collection: 'guide-templates',
    where: {
      and: [
        { id: { equals: templateId } },
        { tenant: { equals: tenantId } },
        { status: { equals: 'published' } },
      ],
    },
    limit: 1,
    depth: 0,
    locale: locale as never,
    // Norse-API needs every heading: untranslated ones read as English.
    fallbackLocale: defaultLocale as never,
    pagination: false,
  });
  const template = docs[0];
  if (!template) return null;
  const defaultMax = template.defaultMaxPerSection ?? 25;
  return {
    id: template.id,
    name: template.name,
    description: template.description ?? '',
    removeDuplicates: template.removeDuplicates ?? true,
    sections: (template.sections ?? []).map((section) => ({
      id: section.id ?? '',
      heading: section.heading,
      description: section.description ?? '',
      maxResources: section.maxResources ?? defaultMax,
      sources: (section.sources ?? []).map((source) => ({
        queryType: source.queryType,
        query: source.query,
      })),
    })),
  };
}
