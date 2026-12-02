/**
 * A topic's hub (`/food-pantries`, docs/landing-pages.md, "Topic hub"): the
 * topic's pages in a locale, top level first. Pure.
 */
import type {
  LandingLink,
  LandingRegionType,
  LandingSitemap,
  LandingTopicSlugs,
} from './types';

const LEVELS: LandingRegionType[] = ['state', 'county', 'place'];

export type HubPage = LandingLink;

/**
 * Where `topicSlug`, a slug that is not the topic's current one in `locale`,
 * should land: the topic's current slug in `locale`, `permanent` when it is
 * an old slug of `locale` (it moved: 308), not when it is another locale's
 * (the language switcher keeps the path: 307). Null for a slug no topic
 * ever had, or a topic with no live page in `locale`.
 */
export function topicSlugTarget(
  sitemap: LandingSitemap,
  slugs: LandingTopicSlugs,
  topicSlug: string,
  locale: string,
): { slug: string; permanent: boolean } | null {
  const own = slugs[locale]?.[topicSlug];
  const topicId =
    own ??
    Object.values(slugs).find((bySlug) => topicSlug in bySlug)?.[topicSlug];
  if (!topicId) return null;
  const path = sitemap.entries.find(
    (entry) => entry.topicId === topicId && entry.paths[locale],
  )?.paths[locale];
  const slug = path?.split('/')[0];
  if (!slug || slug === topicSlug) return null;
  return { slug, permanent: own !== undefined };
}

/**
 * The live pages under `topicSlug` in `locale` at the highest level the
 * tenant has (states, else counties, else cities), the topic's id, and the
 * topic's slug in every locale it has (for hreflang).
 */
export function hubPages(
  sitemap: LandingSitemap,
  topicSlug: string,
  locale: string,
): {
  topicId: string;
  pages: HubPage[];
  /** Every live page of the topic in `locale`, whatever its level. */
  all: HubPage[];
  alternates: Record<string, string>;
} | null {
  const prefix = `${topicSlug}/`;
  const under = sitemap.entries.filter((entry) =>
    entry.paths[locale]?.startsWith(prefix),
  );
  if (under.length === 0) return null;
  const { topicId } = under[0];
  // A topic has one slug per locale, so any of its pages gives them all.
  const alternates = Object.fromEntries(
    Object.entries(under[0].paths).map(([l, path]) => [l, path.split('/')[0]]),
  );
  const all = under.map((entry) => ({
    path: entry.paths[locale],
    region: entry.region,
  }));
  for (const level of LEVELS) {
    const pages = all.filter((page) => page.region.type === level);
    if (pages.length > 0) return { topicId, pages, all, alternates };
  }
  return null;
}
