/**
 * Landing-page data as the CMS bridge returns it (docs/landing-pages.md).
 * View models for the public app, not Payload documents.
 */

export type LandingRegionType = 'state' | 'county' | 'place';

export type LandingRegion = {
  /** `state:WA`, `county:53053`, `place:5370000`, `place:gnis:01522828`. */
  id: string;
  type: LandingRegionType;
  /** As the regions index stores it: `Pierce County, WA`, `Tacoma`. */
  name: string;
  /** Postal code. */
  state: string;
  /** Places only: the county containing the place's centroid. */
  countyId?: string | null;
};

export type LandingSearch = {
  queryType: 'taxonomy' | 'text';
  /** Comma-separated taxonomy codes, or the query text. */
  query: string;
};

/** Copy written for a topic or a page, in one locale; empty fields inherit. */
export type LandingCopy = {
  title?: string | null;
  description?: string | null;
  h1?: string | null;
  intro?: string | null;
};

export type LandingLink = {
  /** Path without locale prefix: `food-pantries/tacoma-wa`. */
  path: string;
  region: LandingRegion;
  /**
   * False for a page coverage hides (`noindex` or redirected): not linked
   * from other pages. Missing means listed.
   */
  listed?: boolean;
};

export type LandingPageView = {
  id: string;
  topic: {
    id: string;
    /** In the requested locale. */
    name: string;
    search: LandingSearch;
    copy: LandingCopy;
  };
  region: LandingRegion;
  /** `noindex` pages are shown but not indexed (docs/landing-pages.md, "Coverage"). */
  visibility: 'listed' | 'noindex';
  /** The page's current path in this locale. */
  path: string;
  /** Current path per locale, for hreflang. */
  alternates: Record<string, string>;
  /** State page, then county page, when they exist and are live (listed or not). */
  parents: LandingLink[];
  /** State page → its counties (or cities); county page → its cities. Live only. */
  children: LandingLink[];
  /** Same level: other states, other counties of the state, other cities of the county. Live only. */
  siblings: LandingLink[];
};

export type LandingResolution =
  | { kind: 'page'; page: LandingPageView }
  | {
      kind: 'redirect';
      path: string;
      /**
       * A guess, not a move: the path is another locale's address of the
       * page (a 307, not a 308).
       */
      temporary?: boolean;
      /**
       * The page has too few results: the path is its bigger-area page
       * (docs/landing-pages.md, "Coverage"). Always temporary.
       */
      lowResults?: LowResultsRedirect;
    }
  | { kind: 'gone' }
  | { kind: 'not-found' };

/** One live page with its current path in every locale, for sitemaps. */
export type LandingSitemapEntry = {
  id: string;
  topicId: string;
  region: LandingRegion;
  /** Locale → current path. */
  paths: Record<string, string>;
  /** ISO date of the last slug or copy change. */
  lastModified: string;
};

export type LandingSitemap = {
  /** Topic id → localized name, for grouping the HTML sitemap. */
  topics: Record<string, Record<string, string>>;
  entries: LandingSitemapEntry[];
};

/**
 * Locale → topic slug → topic id, for every topic slug the tenant's
 * addresses ever had (current and old).
 */
export type LandingTopicSlugs = Record<string, Record<string, string>>;

/** A redirect from a page with too few results to a bigger area. */
export type LowResultsRedirect = {
  fromPageId: string;
  toPageId: string;
  /** The page's place slug, for the target's `from` parameter. */
  fromPlace: string;
  fromRegion: LandingRegion;
  fromCount: number | null;
  /** Pages climbed: 1 (city → county, county → state) or 2 (city → state). */
  hops: number;
};
