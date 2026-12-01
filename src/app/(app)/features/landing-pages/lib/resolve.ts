import type {
  LandingPageView,
  LandingRegion,
  LandingResolution,
} from './types';

/** A row of `landing-page-slugs`. */
export type SlugRow = {
  pageId: string;
  locale: string;
  path: string;
  current: boolean;
};

export type PageStatus = 'live' | 'off' | 'retired';

/** What resolution needs to know about a page. */
export type PageRow = {
  id: string;
  status: PageStatus;
  /** Another landing page to send visitors to, when not live. */
  redirectPageId?: string | null;
  /** A site path (e.g. a `/search?…` URL) to send visitors to, when not live. */
  redirectPath?: string | null;
  /**
   * A live page with too few results: its bigger-area page
   * (docs/landing-pages.md, "Coverage").
   */
  coverage?: {
    targetId: string;
    hops: number;
    resultCount: number | null;
    region: LandingRegion;
  } | null;
};

/** Reads resolution needs; the CMS implements it over Payload. */
export interface LandingStore {
  findSlug(locale: string, path: string): Promise<SlugRow | null>;
  /**
   * The path as another locale's address, current ones first; null when no
   * other locale has it.
   */
  findSlugElsewhere(locale: string, path: string): Promise<SlugRow | null>;
  findPage(id: string): Promise<PageRow | null>;
  /** The page's current path in a locale, or null. */
  currentPath(pageId: string, locale: string): Promise<string | null>;
  /** The full view of a live page in a locale. */
  view(pageId: string, locale: string): Promise<LandingPageView | null>;
}

/** Redirect targets are kept chain-free when written; this only guards loops. */
const MAX_HOPS = 5;

/**
 * What a landing-page path answers in a locale:
 *
 * - current slug of a live page → the page, or, when it has too few
 *   results, a temporary redirect to its bigger-area page (`lowResults`);
 * - an old slug of a live page → redirect to its current slug;
 * - a page that is `off` or `retired` → redirect to its target page (in the
 *   same locale) or target path; `retired` with no target → gone (410);
 *   `off` with no target → not found;
 * - a path the locale never had but another locale has (the language
 *   switcher keeps the path and swaps the prefix) → temporary redirect to
 *   that page's path in the locale;
 * - a path no page ever had → not found.
 *
 * Returned redirect paths have no locale prefix when they are landing paths;
 * a `redirectPath` is returned as stored (it starts with `/`).
 */
export async function resolveLandingPath(
  store: LandingStore,
  locale: string,
  path: string,
): Promise<LandingResolution> {
  const own = await store.findSlug(locale, path);
  const slug = own ?? (await store.findSlugElsewhere(locale, path));
  if (!slug) return { kind: 'not-found' };
  const temporary = own ? {} : { temporary: true };

  let pageId = slug.pageId;
  let viaRedirect = !own;
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    const page = await store.findPage(pageId);
    if (!page) return { kind: 'not-found' };

    if (page.status === 'live') {
      // The slug matched is current: no need to look the path up again.
      const current =
        !viaRedirect && slug.current && slug.pageId === page.id
          ? path
          : await store.currentPath(page.id, locale);
      if (!current) return { kind: 'not-found' };
      if (viaRedirect || current !== path) {
        return { kind: 'redirect', path: current, ...temporary };
      }
      if (page.coverage) {
        const target = await store.currentPath(page.coverage.targetId, locale);
        if (target) {
          return {
            kind: 'redirect',
            path: target,
            temporary: true,
            lowResults: {
              fromPageId: page.id,
              toPageId: page.coverage.targetId,
              fromPlace: path.split('/')[1] ?? '',
              fromRegion: page.coverage.region,
              fromCount: page.coverage.resultCount,
              hops: page.coverage.hops,
            },
          };
        }
      }
      const view = await store.view(page.id, locale);
      return view ? { kind: 'page', page: view } : { kind: 'not-found' };
    }

    if (page.redirectPageId) {
      pageId = page.redirectPageId;
      viaRedirect = true;
      continue;
    }
    if (page.redirectPath) {
      return { kind: 'redirect', path: page.redirectPath, ...temporary };
    }
    return page.status === 'retired' ? { kind: 'gone' } : { kind: 'not-found' };
  }
  return { kind: 'not-found' };
}
