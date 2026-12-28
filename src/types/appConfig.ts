import type { RadiusMatch, Unlocated } from './areaSearch';
import { ResourceDirectoryBadgeListItem } from '@/payload/collections/ResourceDirectories/types/badge';
import { ResourceDirectory } from '@/payload/payload-types';

import { Nullable } from './common';

export type SearchEngine = 'classic' | 'hybrid' | 'ai_classification';

type PayloadPrintableDirectoryUserGroup = NonNullable<
  NonNullable<
    NonNullable<ResourceDirectory['printableDirectories']>['userGroups']
  >
>[number];

export type PrintableDirectoryCapability = NonNullable<
  NonNullable<PayloadPrintableDirectoryUserGroup['capabilities']>[number]
>;

export type PrintableDirectoryUserGroup = {
  name: string;
  emails: string[];
  domains: string[];
  capabilities: PrintableDirectoryCapability[];
};

/** A user's resolved printable directory access. */
export type PrintableDirectoryViewerAccess = {
  canAccess: boolean;
  capabilities: PrintableDirectoryCapability[];
};

type Menu = {
  name: string;
  href?: Nullable<string>;
  openInNewTab?: Nullable<boolean>;
};

export type AppConfig = {
  accessibility: {
    fontSize: {
      allowedValues: string[];
    };
  };
  baseUrl: string;
  /**
   * Per-tenant search-engine de-indexing flag (`tenants.seo.noindex`).
   * When true, this branded domain is served with a noindex directive.
   */
  noindex?: boolean;
  /**
   * The host canonical tags, hreflang links and sitemap URLs name: the
   * tenant's first trusted domain; null when the tenant has no domain.
   */
  canonicalHost?: string | null;
  brand: {
    name: string;
    logoUrl?: string;
    faviconUrl?: string;
    openGraphUrl?: string;
    ctaText?: string;
    theme: {
      primaryColor?: string;
      secondaryColor?: string;
      borderRadius?: string;
    };
  };
  contact: {
    number?: string;
    email?: string;
  };
  sms: {
    provider: 'Twilio' | 'EMS';
  } | null;
  featureFlags: {
    enablePrintableDirectories: boolean;
    enableOrganizationSearch: boolean;
    enableV2Api: boolean;
    requireUserLocation: boolean;
    showAgeFilter: boolean;
    enableExpertView: boolean;
    showFeedbackButtonGlobal: boolean;
    showFeedbackButtonOnResourcePages: boolean;
    showHomePageTour: boolean;
    showPrintButton: boolean;
    showSearchAndResourceServiceName: boolean;
    showSuggestionListTaxonomyBadge: boolean;
    showOrganizationLocationBadge: boolean;
    showUseMyLocationButtonOnDesktop: boolean;
    turnResourceCardTaxonomiesIntoLinks: boolean;
    requireAuthenticationForFavorites: boolean;
    /** SEO landing pages and their sitemaps (docs/landing-pages.md). */
    enableLandingPages: boolean;
  };
  /** Landing-page copy templates in this locale (docs/landing-pages.md). */
  landingPages: {
    /** Coverage minimums (docs/landing-pages.md, "Coverage"); -1 or 0 is off. */
    indexMinResults: number;
    redirectMinResults: number;
    /**
     * Locales search engines are pointed to: sitemaps, hreflang and the
     * indexable HTML sitemap. Pages in other locales get `noindex, nofollow`.
     * Never empty (the default locale when nothing is selected).
     */
    indexedLocales: string[];
    templates: {
      title?: string | null;
      description?: string | null;
      h1?: string | null;
      intro?: string | null;
    };
  };
  /** Printable guides (docs/guides.md); `enabled` is the feature flag. */
  guides: {
    enabled: boolean;
    homePlacement: 'below_topics' | 'above_topics' | 'hidden';
    homeLayout: 'carousel' | 'grid';
    homeLimit: number;
    showInHeaderMenu: boolean;
    showOrganizationLink: boolean;
    /** In this locale, else English; null means the built-in text. */
    texts: {
      heading: string | null;
      intro: string | null;
      organizationLink: string | null;
    };
  };
  printableDirectories: {
    accessMode: 'everyone' | 'allowlist';
    allowedEmails: string[];
    allowedDomains: string[];
    userGroups: PrintableDirectoryUserGroup[];
  };
  footer: {
    customMenu: Menu[];
    copyright?: string;
    disclaimer?: string;
  };
  header: {
    customMenu: Menu[];
    customHomeUrl?: string;
    favoritesButtonLabel?: string;
    feedbackButtonLabel?: string;
    feedbackUrl?: string;
    safeExit?: {
      enabled?: boolean;
      text?: string;
      url?: string;
      target?: '_self' | '_blank';
    };
    searchUrl?: string;
    position: 'sticky' | 'static';
  };
  i18n: {
    defaultLocale: string;
    locales: string[];
  };
  meta: {
    description: string;
    title: string;
  };
  pages: {
    accessibilityPage: {
      enabled: boolean;
      title?: string;
      content?: string;
    };
    privacyPolicyPage: {
      enabled: boolean;
      title?: string;
      content?: string;
    };
    termsOfUsePage: {
      enabled: boolean;
      title?: string;
      content?: string;
    };
  };
  resource: {
    categoriesText?: string;
    lastAssuredText?: string;
    layout: {
      leftColumn: NonNullable<ResourceDirectory['resource']>['leftColumn'];
      rightColumn: NonNullable<ResourceDirectory['resource']>['rightColumn'];
    };
  };
  search: {
    facets: {
      name: string;
      facet: string;
      showInDetails?: boolean;
      sortBy?: 'count' | 'name' | 'valueOrder' | 'dayOfWeek';
      valueOrder?: string[];
      excludeValues?: string[];
    }[];
    map: {
      center: [number, number];
      zoom: number;
    };
    radiusOptions: {
      value?: number;
    }[];
    defaultRadius?: number;
    searchEngine: SearchEngine;
    hotlines?: { label: string; number: string }[];
    resultsLimit: number;
    pinnedResourcesMode: 'ignore' | 'boost' | 'top';
    /** Sent as `radius_match` with every area search with a radius. */
    radiusMatch: RadiusMatch;
    /** Sent as `unlocated` with every area search (`region`). */
    unlocatedInAreaSearch: Unlocated;
    /** v2 only: `group_by=service` (default) or `location` on the v2 search call. */
    groupV2ByService: boolean;
    texts?: {
      title?: string;
      queryInputPlaceholder?: string;
      locationInputPlaceholder?: string;
      suggestionHeaders?: {
        suggestions?: string;
        categories?: string;
        taxonomies?: string;
        organizations?: string;
      };
      viewDetailsText?: string;
      viewDetailsButtonVariant?: 'default' | 'secondary' | 'ghost' | 'link';
      noResultsTitle?: string;
      noResultsFallbackText?: string;
    };
    cardLayout?: NonNullable<ResourceDirectory['search']['cardLayout']>;
  };
  sessionId: string;
  /** `ANALYTICS_V2_BROWSER_EVENTS` is on: the page may keep a visitorId for visit_link (ISS-3178). */
  analyticsV2BrowserEvents?: boolean;
  badges: ResourceDirectoryBadgeListItem[];
  suggestions: {
    value: string;
    taxonomies: string;
  }[];
  tenantId: string;
  alerts?: {
    text: string;
    buttonText?: string;
    url?: string;
    target?: '_self' | '_blank';
    variant?: 'destructive' | 'default';
  }[];
  gtmContainerId?: string;
  heroUrl?: string;
  highlights?: {
    sectionTitle?: string;
    enableCarouselAutoplay?: boolean;
    autoplayInterval?: number;
    items?: {
      image?: string;
      title: string;
      description?: string;
      buttonText?: string;
      buttonUrl?: string;
      openInNewTab?: boolean;
    }[];
  };
  matomoContainerUrl?: string;
  umamiWebsiteId?: string;
  newLayout?: {
    callouts?: {
      options?: {
        type: 'Call' | 'SMS' | 'Chat' | 'Email';
        customImg?: string;
        description?: string;
        title?: string;
        url?: string;
        urlTarget?: '_self' | '_blank';
      }[];
      title?: string;
    };
    enabled?: boolean;
    headerStart?: string;
    headerEnd?: string;
    heroUrl?: string;
    logoUrl?: string;
  };
  providers?: {
    name?: string;
    href?: string;
    logo?: string;
    target?: '_self' | '_blank';
  }[];
  providersCustomHeading?: string;
  topics: {
    iconSize: 'small' | 'medium';
    imageBorderRadius?: number;
    list: {
      name: string;
      image?: string;
      href?: string;
      target?: '_self' | '_blank';
      subtopics: {
        name: string;
        queryType?: 'taxonomy' | 'text' | 'link';
        query?: string;
        href?: string;
        target?: '_self' | '_blank';
      }[];
    }[];
    backText?: string;
    customHeading?: string;
  };
};
