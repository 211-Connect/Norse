import { DEFAULT_RADIUS_MATCH, DEFAULT_UNLOCATED } from '@/types/areaSearch';
import { tenantCanonicalHost } from '@/utils/canonicalHost';
import { TypedLocale } from 'payload';

import { findResourceDirectoryByHost } from '@/payload/collections/ResourceDirectories/actions';
import { indexedLandingLocales } from '@/app/(app)/features/landing-pages/lib/seo';
import { defaultLocale } from '@/payload/i18n/locales';
import {
  ResourceDirectory,
  Tenant,
  TenantMedia,
} from '@/payload/payload-types';
import { AppConfig } from '@/types/appConfig';
import { searchHotlinesFor } from '@/utils/hotlines';

import { DEFAULT_RESOURCE_LAYOUT } from '../../features/resource/types/layout-config';
import { DEFAULT_SEARCH_CARD_LAYOUT } from '../../features/search/types/card-layout-config';
import { DEFAULT_BADGE_COLOR } from '../theme/theme-config';
import { applyTemplateTags } from './applyTemplateTags';
import { withMenuNameFallback } from './customMenu';

/**
 * Builds a tenant's app config from its Payload documents. Reads the
 * database, so it runs in the CMS only; the public app gets the result from
 * the CMS internal API through `getAppConfig` (`./appConfig.ts`). See
 * docs/cms-app-separation-plan.md.
 */

/** The app config without its per-request fields. */
export type CachedAppConfig = Omit<AppConfig, 'baseUrl' | 'sessionId'>;

function getMediaUrl(media?: TenantMedia | number | null): string | undefined {
  if (typeof media === 'number' || !media) return undefined;
  return media?.url || undefined;
}

function getTenant(resourceDirectory: ResourceDirectory): Tenant | undefined {
  if (typeof resourceDirectory.tenant === 'string') {
    return undefined;
  }

  return resourceDirectory.tenant ?? undefined;
}

function getTenantId(resourceDirectory: ResourceDirectory): string {
  if (typeof resourceDirectory.tenant === 'string') {
    return resourceDirectory.tenant;
  }

  return resourceDirectory.tenant?.id || 'unknown';
}

function getTenantMainUmamiWebsiteId(
  resourceDirectory: ResourceDirectory,
): string | undefined {
  const websiteId = getTenant(resourceDirectory)?.analytics?.umamiWebsiteId;

  if (!websiteId) {
    return undefined;
  }

  return websiteId.trim() || undefined;
}

function getSmsConfig(resourceDirectory: ResourceDirectory): AppConfig['sms'] {
  const sms = getTenant(resourceDirectory)?.sms;

  if (!sms?.smsProvider) {
    return null;
  }

  if (sms.smsProvider === 'Twilio') {
    const twilio = sms.twilio;
    const hasTwilioConfig = Boolean(
      twilio?.phoneNumber &&
      twilio?.apiKey &&
      twilio?.apiKeySid &&
      twilio?.accountSid,
    );

    return hasTwilioConfig ? { provider: sms.smsProvider } : null;
  }

  const ems = sms.ems;
  const hasEmsConfig = Boolean(ems?.apiKey || ems?.shortCode || ems?.keyword);

  return hasEmsConfig ? { provider: sms.smsProvider } : null;
}

/** Printable guides settings (docs/guides.md); texts fall back to English. */
function buildGuidesConfig(
  resourceDirectory: ResourceDirectory,
  englishResourceDirectory: ResourceDirectory | null | undefined,
): AppConfig['guides'] {
  const guides = resourceDirectory.guides;
  const english = englishResourceDirectory?.guides?.texts;
  const text = (key: keyof AppConfig['guides']['texts']): string | null =>
    guides?.texts?.[key]?.trim() || english?.[key]?.trim() || null;
  return {
    enabled: resourceDirectory.featureFlags?.enableGuides ?? false,
    homePlacement: guides?.homePlacement ?? 'below_topics',
    homeLayout: guides?.homeLayout ?? 'carousel',
    homeLimit: guides?.homeLimit ?? 4,
    showInHeaderMenu: guides?.showInHeaderMenu ?? true,
    showOrganizationLink:
      (guides?.showOrganizationLink ?? false) &&
      (resourceDirectory.featureFlags?.enablePrintableDirectories ?? false),
    texts: {
      heading: text('heading'),
      intro: text('intro'),
      organizationLink: text('organizationLink'),
    },
  };
}

function getTenantI18n(resourceDirectory: ResourceDirectory): {
  defaultLocale: string;
  locales: string[];
} {
  if (typeof resourceDirectory.tenant === 'string') {
    return {
      defaultLocale,
      locales: [defaultLocale],
    };
  }

  return {
    defaultLocale: resourceDirectory.tenant?.defaultLocale || defaultLocale,
    locales: resourceDirectory.tenant?.enabledLocales || [defaultLocale],
  };
}

type CustomAttributeItem = {
  componentId: string;
  id?: string | null;
  customAttribute?: {
    title?: string | null;
    subtitle?: string | null;
    description?: string | null;
    [key: string]: any;
  } | null;
  [key: string]: any;
};

type LayoutColumnGroup = NonNullable<
  ResourceDirectory['resource']
>['leftColumn'];
type LayoutGroupItem = NonNullable<NonNullable<LayoutColumnGroup>[number]>;
type LayoutItem = NonNullable<NonNullable<LayoutGroupItem['items']>[number]>;

function mergeCustomAttribute<T extends CustomAttributeItem>(
  item: T,
  fallbackItem?: T,
): T {
  if (
    item.componentId !== 'customAttribute' ||
    !item.customAttribute ||
    !fallbackItem?.customAttribute
  ) {
    return item;
  }

  return {
    ...item,
    customAttribute: {
      ...item.customAttribute,
      title:
        item.customAttribute.title ||
        fallbackItem.customAttribute.title ||
        null,
      subtitle:
        item.customAttribute.subtitle ||
        fallbackItem.customAttribute.subtitle ||
        null,
      description:
        item.customAttribute.description ||
        fallbackItem.customAttribute.description ||
        null,
    },
  };
}

function findFallbackById<T extends { id?: string | null }>(
  current: T | undefined,
  fallbackItems: T[] | undefined,
): T | undefined {
  if (!current?.id || !fallbackItems?.length) {
    return undefined;
  }

  return fallbackItems.find((item) => item.id === current.id);
}

function applyCustomAttributeFallback(
  column: NonNullable<ResourceDirectory['resource']>['leftColumn'],
  fallbackColumn: NonNullable<ResourceDirectory['resource']>['leftColumn'],
): NonNullable<ResourceDirectory['resource']>['leftColumn'] {
  if (!column || !fallbackColumn) return column;

  return column.map((group, groupIndex) => {
    const fallbackGroup =
      findFallbackById<LayoutGroupItem>(group, fallbackColumn) ??
      fallbackColumn[groupIndex];
    if (!fallbackGroup || !group.items) return group;

    return {
      ...group,
      items: group.items.map((item, itemIndex) =>
        mergeCustomAttribute(
          item,
          findFallbackById<LayoutItem>(
            item,
            fallbackGroup.items ?? undefined,
          ) ?? fallbackGroup.items?.[itemIndex],
        ),
      ),
    };
  });
}

function applyCardLayoutCustomAttributeFallback(
  cardLayout: NonNullable<ResourceDirectory['search']['cardLayout']>,
  fallbackCardLayout?: NonNullable<
    ResourceDirectory['search']['cardLayout']
  > | null,
): NonNullable<ResourceDirectory['search']['cardLayout']> {
  if (!cardLayout || !fallbackCardLayout) {
    return DEFAULT_SEARCH_CARD_LAYOUT;
  }

  return cardLayout.map((item, itemIndex) =>
    mergeCustomAttribute(
      item,
      findFallbackById(item, fallbackCardLayout) ??
        fallbackCardLayout[itemIndex],
    ),
  );
}

export async function buildAppConfig(
  host: string,
  locale: string,
): Promise<CachedAppConfig> {
  const resourceDirectory = await findResourceDirectoryByHost(
    host,
    locale as TypedLocale,
  );

  // English fallback for texts a non-English locale leaves empty.
  const englishResourceDirectory =
    resourceDirectory && locale !== 'en'
      ? await findResourceDirectoryByHost(host, 'en')
      : null;

  return buildAppConfigFromResourceDirectory(
    resourceDirectory,
    englishResourceDirectory,
    locale,
  );
}

/**
 * The app config for already-loaded resource directories (depth 1, so the
 * tenant and media are populated). No database access: the CMS save hooks
 * call it with documents read inside the save's transaction
 * (`pushPublicAppConfigToCache`), so what they publish matches the website.
 */
export function buildAppConfigFromResourceDirectory(
  resourceDirectory: ResourceDirectory | null,
  englishResourceDirectory: ResourceDirectory | null,
  locale: string,
): CachedAppConfig {
  // [longitude, latitude], like the stored centers and the map libraries.
  // This was latitude first, which put directories with no center at
  // latitude -98.58.
  let map: AppConfig['search']['map'] = {
    center: [-98.5794797, 39.8283459], // Center of USA
    zoom: 7,
  };

  if (!resourceDirectory) {
    return {
      accessibility: {
        fontSize: {
          allowedValues: ['1rem'],
        },
      },
      brand: {
        name: '',
        theme: {},
      },
      contact: {},
      sms: null,
      featureFlags: {
        enablePrintableDirectories: false,
        enableOrganizationSearch: false,
        enableV2Api: false,
        requireAuthenticationForFavorites: false,
        requireUserLocation: false,
        showAgeFilter: false,
        showFeedbackButtonGlobal: false,
        showFeedbackButtonOnResourcePages: false,
        showHomePageTour: false,
        showPrintButton: false,
        showSearchAndResourceServiceName: false,
        showSuggestionListTaxonomyBadge: false,
        showOrganizationLocationBadge: false,
        showUseMyLocationButtonOnDesktop: false,
        turnResourceCardTaxonomiesIntoLinks: true,
        enableLandingPages: false,
      },
      landingPages: {
        indexMinResults: -1,
        redirectMinResults: -1,
        indexedLocales: [defaultLocale],
        templates: {},
      },
      guides: {
        enabled: false,
        homePlacement: 'hidden',
        homeLayout: 'carousel',
        homeLimit: 4,
        showInHeaderMenu: false,
        showOrganizationLink: false,
        texts: { heading: null, intro: null, organizationLink: null },
      },
      printableDirectories: {
        accessMode: 'allowlist',
        allowedEmails: [],
        allowedDomains: [],
        userGroups: [],
      },
      footer: {
        customMenu: [],
      },
      header: {
        customMenu: [],
        position: 'sticky',
      },
      i18n: {
        defaultLocale,
        locales: [defaultLocale],
      },
      meta: {
        description: '',
        title: '',
      },
      pages: {
        accessibilityPage: {
          enabled: false,
        },
        privacyPolicyPage: {
          enabled: false,
        },
        termsOfUsePage: {
          enabled: false,
        },
      },
      resource: {
        categoriesText: undefined,
        lastAssuredText: undefined,
        layout: {
          leftColumn: [],
          rightColumn: [],
        },
      },
      search: {
        facets: [],
        map,
        radiusOptions: [],
        searchEngine: 'classic',
        resultsLimit: 25,
        pinnedResourcesMode: 'boost',
        radiusMatch: DEFAULT_RADIUS_MATCH,
        unlocatedInAreaSearch: DEFAULT_UNLOCATED,
        groupV2ByService: true,
      },
      badges: [],
      suggestions: [],
      topics: {
        iconSize: 'small',
        list: [],
      },
      tenantId: 'unknown',
    };
  }

  const i18n = getTenantI18n(resourceDirectory);

  try {
    const parsedCenter = JSON.parse(resourceDirectory.search.map.center);

    if (!Array.isArray(parsedCenter) || parsedCenter.length !== 2) {
      throw new Error('Parsed center is not an array');
    }

    map = {
      center: parsedCenter as [number, number],
      zoom: resourceDirectory.search.map.zoom,
    };
  } catch {}

  const newLayout: AppConfig['newLayout'] = resourceDirectory.newLayout
    ? {
        enabled: resourceDirectory.newLayout.enabled ?? false,
        headerStart: resourceDirectory.newLayout.headerStart ?? undefined,
        headerEnd: resourceDirectory.newLayout.headerEnd ?? undefined,
        heroUrl: getMediaUrl(resourceDirectory.newLayout.hero),
        logoUrl: getMediaUrl(resourceDirectory.newLayout.logo),
        callouts: {
          options: (resourceDirectory.newLayout.callouts?.options ?? []).map(
            (callout) => ({
              title: callout.title ?? undefined,
              description: callout.description ?? undefined,
              type: callout.type,
              customImg: getMediaUrl(callout.customImg),
              url: callout.url ?? undefined,
              urlTarget: callout.openInNewTab ? '_blank' : undefined,
            }),
          ),
          title: resourceDirectory.newLayout.callouts?.title ?? undefined,
        },
      }
    : undefined;

  const heroUrl =
    newLayout?.heroUrl ?? getMediaUrl(resourceDirectory.brand.hero);
  const activeAlerts = (resourceDirectory.common?.alert ?? []).filter(
    (alert) => alert.isActive !== false,
  );

  let a11yAllowedFontSizes: string[] = ['1rem'];
  if (resourceDirectory.accessibility?.fontSizeAdjustment) {
    a11yAllowedFontSizes.push(
      resourceDirectory.accessibility.fontSizeAdjustment,
    );
  }

  const config: CachedAppConfig = {
    accessibility: {
      fontSize: {
        allowedValues: a11yAllowedFontSizes,
      },
    },
    brand: {
      name: resourceDirectory.name,
      logoUrl: getMediaUrl(resourceDirectory.brand.logo),
      faviconUrl: getMediaUrl(resourceDirectory.brand.favicon),
      openGraphUrl: getMediaUrl(resourceDirectory.brand.openGraph),
      ctaText: resourceDirectory.brand.printableDocuments?.ctaText ?? undefined,
      theme: {
        borderRadius: resourceDirectory.brand.theme.borderRadius ?? undefined,
        primaryColor: resourceDirectory.brand.theme.primaryColor ?? undefined,
        secondaryColor:
          resourceDirectory.brand.theme.secondaryColor ?? undefined,
      },
    },
    contact: {
      number: resourceDirectory.brand.phoneNumber ?? undefined,
      email: resourceDirectory.brand.email ?? undefined,
    },
    sms: getSmsConfig(resourceDirectory),
    featureFlags: {
      enablePrintableDirectories:
        resourceDirectory.featureFlags?.enablePrintableDirectories ?? false,
      enableOrganizationSearch:
        resourceDirectory.featureFlags?.enableOrganizationSearch ?? false,
      enableV2Api: resourceDirectory.featureFlags?.enableV2Api ?? false,
      requireAuthenticationForFavorites:
        resourceDirectory.featureFlags?.requireAuthenticationForFavorites ??
        false,
      requireUserLocation:
        resourceDirectory.featureFlags?.requireUserLocation ?? false,
      showFeedbackButtonGlobal:
        resourceDirectory.featureFlags?.showFeedbackButtonGlobal ?? false,
      showFeedbackButtonOnResourcePages:
        resourceDirectory.featureFlags?.showFeedbackButtonOnResourcePages ??
        false,
      showHomePageTour:
        resourceDirectory.featureFlags?.showHomePageTour ?? false,
      showPrintButton: resourceDirectory.featureFlags?.showPrintButton ?? false,
      showSearchAndResourceServiceName:
        resourceDirectory.featureFlags?.showSearchAndResourceServiceName ??
        false,
      showSuggestionListTaxonomyBadge:
        resourceDirectory.featureFlags?.showSuggestionListTaxonomyBadge ??
        false,
      showOrganizationLocationBadge:
        resourceDirectory.featureFlags?.showOrganizationLocationBadge ?? false,
      showUseMyLocationButtonOnDesktop:
        resourceDirectory.featureFlags?.showUseMyLocationButtonOnDesktop ??
        false,
      turnResourceCardTaxonomiesIntoLinks:
        resourceDirectory.featureFlags?.turnResourceCardTaxonomiesIntoLinks ??
        true,
      showAgeFilter: resourceDirectory.featureFlags?.showAgeFilter ?? false,
      enableLandingPages:
        resourceDirectory.featureFlags?.enableLandingPages ?? false,
    },
    landingPages: {
      indexMinResults: resourceDirectory.landingPages?.indexMinResults ?? 0,
      redirectMinResults:
        resourceDirectory.landingPages?.redirectMinResults ?? 0,
      indexedLocales: indexedLandingLocales(
        resourceDirectory.landingPages?.indexedLocales,
        i18n.defaultLocale,
      ),
      templates: resourceDirectory.landingPages?.templates ?? {},
    },
    guides: buildGuidesConfig(resourceDirectory, englishResourceDirectory),
    printableDirectories: {
      accessMode:
        resourceDirectory.printableDirectories?.accessMode ?? 'allowlist',
      allowedEmails:
        resourceDirectory.printableDirectories?.allowedEmails?.map(
          ({ email }) => email,
        ) ?? [],
      allowedDomains:
        resourceDirectory.printableDirectories?.allowedDomains?.map(
          ({ domain }) => domain,
        ) ?? [],
      userGroups:
        resourceDirectory.printableDirectories?.userGroups?.map((group) => ({
          name: group.name,
          emails: group.emails?.map(({ email }) => email) ?? [],
          domains: group.domains?.map(({ domain }) => domain) ?? [],
          capabilities: group.capabilities ?? [],
        })) ?? [],
    },
    gtmContainerId:
      getTenant(resourceDirectory)?.common?.gtmContainerId ?? undefined,
    footer: {
      customMenu: withMenuNameFallback(
        resourceDirectory.footer?.customMenu,
        englishResourceDirectory?.footer?.customMenu,
      ),
      copyright: resourceDirectory.footer?.copyright ?? undefined,
      disclaimer: resourceDirectory.footer?.disclaimer ?? undefined,
    },
    header: {
      customMenu: withMenuNameFallback(
        resourceDirectory.header?.customMenu,
        englishResourceDirectory?.header?.customMenu,
      ),
      customHomeUrl: resourceDirectory.header?.customHomeUrl ?? undefined,
      favoritesButtonLabel:
        resourceDirectory.header?.favoritesButtonLabel ?? undefined,
      feedbackButtonLabel:
        resourceDirectory.header?.feedbackButtonLabel ?? undefined,
      feedbackUrl: resourceDirectory.header?.feedbackUrl ?? undefined,
      safeExit: resourceDirectory.header?.safeExit
        ? {
            enabled: resourceDirectory.header.safeExit.enabled ?? false,
            text: resourceDirectory.header.safeExit.text ?? undefined,
            url: resourceDirectory.header.safeExit.url ?? undefined,
            target: resourceDirectory.header.safeExit.openInNewTab
              ? '_blank'
              : undefined,
          }
        : undefined,
      searchUrl: resourceDirectory.header?.searchUrl ?? undefined,
      position: resourceDirectory.header?.position ?? 'sticky',
    },
    i18n,
    matomoContainerUrl:
      getTenant(resourceDirectory)?.common?.matomoContainerUrl ?? undefined,
    umamiWebsiteId: getTenantMainUmamiWebsiteId(resourceDirectory),
    meta: {
      description: resourceDirectory.brand.meta?.description ?? '',
      title: resourceDirectory.brand.meta?.title ?? '',
    },
    pages: {
      accessibilityPage: {
        content: resourceDirectory.accessibilityPage?.content ?? undefined,
        enabled: resourceDirectory.accessibilityPage?.enabled ?? true,
        title: resourceDirectory.accessibilityPage?.title ?? 'Accessibility',
      },
      privacyPolicyPage: {
        content: resourceDirectory.privacyPolicyPage?.content ?? undefined,
        enabled: resourceDirectory.privacyPolicyPage?.enabled ?? true,
        title: resourceDirectory.privacyPolicyPage?.title ?? undefined,
      },
      termsOfUsePage: {
        content: resourceDirectory.termsOfUsePage?.content ?? undefined,
        enabled: resourceDirectory.termsOfUsePage?.enabled ?? false,
        title: resourceDirectory.termsOfUsePage?.title ?? undefined,
      },
    },
    resource: {
      categoriesText: resourceDirectory.resource?.categoriesText ?? undefined,
      lastAssuredText: resourceDirectory.resource?.lastAssuredText ?? undefined,
      layout: resourceDirectory.resource?.useCustomLayout
        ? {
            leftColumn: applyCustomAttributeFallback(
              resourceDirectory.resource.leftColumn,
              englishResourceDirectory?.resource?.leftColumn,
            ),
            rightColumn: applyCustomAttributeFallback(
              resourceDirectory.resource.rightColumn,
              englishResourceDirectory?.resource?.rightColumn,
            ),
          }
        : DEFAULT_RESOURCE_LAYOUT,
    },
    search: {
      facets: (resourceDirectory.search.facets ?? [])
        .filter(({ name }) => name)
        .map(
          ({
            name,
            facet,
            showInDetails,
            sortBy,
            valueOrder,
            excludeValues,
          }) => ({
            name: name!,
            facet,
            showInDetails: Boolean(showInDetails ?? true),
            sortBy:
              sortBy === 'name'
                ? 'name'
                : sortBy === 'valueOrder'
                  ? 'valueOrder'
                  : sortBy === 'dayOfWeek'
                    ? 'dayOfWeek'
                    : 'count',
            valueOrder: (valueOrder ?? [])
              .map((entry) => entry.value?.trim())
              .filter(Boolean) as string[],
            excludeValues: (excludeValues ?? [])
              .map((e) => e.value)
              .filter(Boolean) as string[],
          }),
        ),
      map,
      radiusOptions:
        resourceDirectory.search.searchSettings.radiusSelectValues ?? [],
      defaultRadius:
        resourceDirectory.search.searchSettings.defaultRadius ?? undefined,
      searchEngine:
        resourceDirectory.search.searchSettings.searchEngine ?? 'classic',
      ...searchHotlinesFor(
        resourceDirectory.featureFlags?.enableV2Api,
        resourceDirectory.search.searchSettings.hotlines,
      ),
      resultsLimit: resourceDirectory.search.searchSettings.resultsLimit ?? 25,
      pinnedResourcesMode:
        resourceDirectory.search.searchSettings.pinnedResourcesMode ?? 'boost',
      radiusMatch:
        resourceDirectory.search.searchSettings.radiusMatch ??
        DEFAULT_RADIUS_MATCH,
      unlocatedInAreaSearch:
        resourceDirectory.search.searchSettings.unlocatedInAreaSearch ??
        DEFAULT_UNLOCATED,
      groupV2ByService:
        resourceDirectory.search.searchSettings.groupV2ByService ?? true,
      texts: {
        locationInputPlaceholder:
          resourceDirectory.search.texts?.locationInputPlaceholder ?? undefined,
        noResultsTitle:
          resourceDirectory.search.texts?.noResultsTitle ?? undefined,
        noResultsFallbackText:
          resourceDirectory.search.texts?.noResultsFallbackText ?? undefined,
        queryInputPlaceholder:
          resourceDirectory.search.texts?.queryInputPlaceholder ?? undefined,
        suggestionHeaders: {
          categories: resourceDirectory.topics?.customHeading ?? undefined,
          suggestions:
            resourceDirectory.search.texts?.suggestionHeaders?.suggestions ??
            undefined,
          taxonomies:
            resourceDirectory.search.texts?.suggestionHeaders?.taxonomies ??
            undefined,
          organizations:
            resourceDirectory.search.texts?.suggestionHeaders?.organizations ??
            undefined,
        },
        title: resourceDirectory.search.texts?.title ?? undefined,
        viewDetailsButtonVariant:
          resourceDirectory.search.texts?.viewDetailsButtonVariant ?? undefined,
        viewDetailsText:
          resourceDirectory.search.texts?.viewDetailsText ?? undefined,
      },
      cardLayout:
        resourceDirectory.search.cardLayout &&
        resourceDirectory.search.useCustomCardLayout
          ? applyCardLayoutCustomAttributeFallback(
              resourceDirectory.search.cardLayout,
              locale === 'en'
                ? resourceDirectory.search.cardLayout
                : englishResourceDirectory?.search.cardLayout,
            )
          : DEFAULT_SEARCH_CARD_LAYOUT,
    },
    noindex: getTenant(resourceDirectory)?.seo?.noindex ?? false,
    canonicalHost: tenantCanonicalHost(getTenant(resourceDirectory)),
    badges:
      resourceDirectory.badges?.list
        ?.filter((badge) => badge.filter)
        ?.map((badge) => ({
          ...badge,
          style: badge.style || 'bold',
          color: badge.color || DEFAULT_BADGE_COLOR,
          icon: badge.icon,
        })) || [],
    suggestions:
      resourceDirectory.suggestions?.map((suggestion) => ({
        value: suggestion.value,
        taxonomies: suggestion.taxonomies,
      })) || [],
    tenantId: getTenantId(resourceDirectory),
    topics: {
      backText: resourceDirectory.topics?.backText ?? undefined,
      customHeading: resourceDirectory.topics?.customHeading ?? undefined,
      iconSize: resourceDirectory.topics?.iconSize ?? 'small',
      imageBorderRadius: resourceDirectory.topics?.imageBorderRadius ?? 0,
      list: (resourceDirectory.topics?.list ?? []).map(
        ({ name, href, id, image, subtopics, openInNewTab }) => ({
          name,
          href: href ?? undefined,
          id: id ?? undefined,
          image: getMediaUrl(image),
          subtopics:
            subtopics?.map(
              ({ name, query, queryType, href, openInNewTab }) => ({
                name,
                query: queryType === 'link' ? undefined : (query ?? undefined),
                queryType: queryType ?? undefined,
                href: queryType === 'link' ? (href ?? undefined) : undefined,
                target: openInNewTab ? '_blank' : undefined,
              }),
            ) || [],
          target: openInNewTab ? '_blank' : undefined,
        }),
      ),
    },
    alerts: activeAlerts
      .map((alert, index) => {
        const englishAlerts = englishResourceDirectory?.common?.alert ?? [];
        const fallbackAlert =
          findFallbackById(alert, englishAlerts) ?? englishAlerts[index];
        const text = alert.text || fallbackAlert?.text;

        if (!text?.trim()) {
          return null;
        }

        return {
          text,
          buttonText:
            (alert.buttonText || fallbackAlert?.buttonText) ?? undefined,
          target: alert.openInNewTab ? ('_blank' as const) : undefined,
          url: alert.url ?? undefined,
          variant: alert.variant ?? undefined,
        };
      })
      .filter((alert): alert is NonNullable<typeof alert> => alert !== null),
    heroUrl,
    highlights: resourceDirectory.highlights
      ? {
          sectionTitle: resourceDirectory.highlights.sectionTitle ?? undefined,
          enableCarouselAutoplay:
            resourceDirectory.highlights.enableCarouselAutoplay ?? false,
          autoplayInterval: resourceDirectory.highlights.autoplayInterval ?? 5,
          items: (resourceDirectory.highlights.items ?? [])
            .filter((item) => item.isActive !== false)
            .map((item) => ({
              image: getMediaUrl(item.image),
              title: item.title,
              description: item.description ?? undefined,
              buttonText: item.buttonText ?? undefined,
              buttonUrl: item.buttonUrl ?? undefined,
              openInNewTab: item.openInNewTab ?? false,
            })),
        }
      : undefined,
    newLayout,
    providers: resourceDirectory.common?.dataProviders?.map((provider) => ({
      href: provider.url ?? undefined,
      logo: getMediaUrl(provider.logo),
      name: provider.name || undefined,
      target: provider.openInNewTab ? '_blank' : undefined,
    })),
    providersCustomHeading:
      resourceDirectory.common?.customDataProvidersHeading ?? undefined,
  };

  // Replace {name}/{phone}/{email} in every CMS string (docs/template-tags.md).
  return applyTemplateTags(config, {
    name: config.brand.name,
    phone: config.contact.number,
    email: config.contact.email,
  });
}
