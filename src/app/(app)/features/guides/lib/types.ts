import type { LandingRegion } from '@/app/(app)/features/landing-pages/lib/types';

/**
 * Printable guides as the CMS bridge returns them (docs/guides.md). View
 * models for the public app, not Payload documents; texts in one locale.
 */

/** A county, city or whole state a guide can be made for. */
export type GuideArea = LandingRegion;

/** A published guide, as cards and the guide dialog show it. */
export type GuideSummary = {
  id: number;
  name: string;
  description: string;
  imageUrl: string | null;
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
  removeDuplicates: boolean;
  sections: {
    id: string;
    heading: string;
    description: string;
    maxResources: number;
    sources: { queryType: 'taxonomy' | 'text'; query: string }[];
  }[];
};
