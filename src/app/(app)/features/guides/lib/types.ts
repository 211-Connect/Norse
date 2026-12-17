import type { LandingRegion } from '@/app/(app)/features/landing-pages/lib/types';

/**
 * Printable guides as the CMS bridge returns them (docs/guides.md). View
 * models for the public app, not Payload documents; texts in one locale.
 */

/** A county, city or whole state a guide can be made for. */
export type GuideArea = LandingRegion;

/**
 * A guide card's picture. `icon`: an SVG or a small image (up to
 * 256 px wide), shown at icon size instead of filling the card.
 */
export type GuideImage = { url: string; icon: boolean };

/** A published guide, as cards and the guide dialog show it. */
export type GuideSummary = {
  id: number;
  name: string;
  /** The guide's pages' address part in this locale (`food-help`). */
  slug: string;
  /**
   * Other slugs that redirect to `slug`: the guide's slugs in other
   * locales and its old ones (docs/guides.md, "Guide pages").
   */
  aliases: string[];
  description: string;
  image: GuideImage | null;
  showOnHome: boolean;
  sections: { id: string; heading: string }[];
};

/** Everything the Guides page and the home section need for one locale. */
export type GuidesData = {
  guides: GuideSummary[];
  /** The areas visitors can choose, states first, then counties and cities. */
  areas: GuideArea[];
};

/** A guide's searches, for making it; never sent to the browser. */
export type GuideTemplateForPreview = {
  id: number;
  name: string;
  description: string;
  removeDuplicates: boolean;
  sections: {
    id: string;
    heading: string;
    description: string;
    maxResources: number;
    sources: { queryType: 'taxonomy' | 'text'; query: string }[];
  }[];
};

/**
 * Which ready-made guides have places (docs/guides.md, "Ready-made
 * guides"), written by the `checkReadyMadeGuides` job in the tenant's
 * default locale. The app keeps only pairs whose guide is still published
 * and whose area is still listed.
 */
export type GuideReadyMadeCheck = {
  checkedAt: string;
  locale: string;
  /** Pairs with at least one place. */
  items: { guideId: number; areaId: string; places: number }[];
};

/**
 * The closest listed area for every county and city of the tenant's states
 * (the area itself, a city's county, else the state), so a visitor's saved
 * search location picks their guide area. Written by the same job.
 */
export type GuideAreaLookup = {
  /** `place:5370000` → `county:53053`. Listed areas are not repeated. */
  byId: Record<string, string>;
  /** `WA|place|tacoma`, `WA|county|pierce county` → area id. */
  byName: Record<string, string>;
};

/** A listed area and its ready-made guides, in the Guides page's order. */
export type ReadyMadeArea = {
  area: GuideArea;
  guideIds: number[];
};

/** The visitor's saved search location, from the `user-pref-*` cookies. */
export type SavedLocation = {
  /** `user-pref-region-id`: set when the visitor picked an area. */
  regionId?: string | null;
  /** Mapbox names after an address search: city, county, state. */
  place?: string | null;
  district?: string | null;
  region?: string | null;
};

/** One place on a guide page: only what the page shows. */
export type GuidePagePlace = {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  website: string | null;
};

/**
 * A made guide as its page shows it (docs/guides.md, "Guide pages"): the
 * sections with places, without the full resources a PDF needs, so it is
 * small enough to keep in memory.
 */
export type GuidePageContent = {
  generatedAt: string;
  sections: {
    id: string;
    heading: string;
    description: string | null;
    places: GuidePagePlace[];
    /** The section's search when it has exactly one: "See more" runs it. */
    search: { queryType: 'taxonomy' | 'text'; query: string } | null;
  }[];
};
