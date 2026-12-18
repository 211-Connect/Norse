import { type Metadata } from 'next/types';

import { shouldBlockCrawlers } from '@/app/(app)/shared/utils/shouldBlockCrawlers';
import { type AppConfig } from '@/types/appConfig';

import { type RawParams, isRefinedRequest, requestedPage } from '../lib/search';
import { landingAlternates } from '../lib/seo';

/**
 * `noindex, follow` when `when`. Only ever adds `noindex`: a deployment that
 * blocks crawlers keeps the layout's `noindex, nofollow`, which an explicit
 * `robots` would replace.
 */
export const noindexWhen = (
  when: boolean,
  { follow = true }: { follow?: boolean } = {},
): Pick<Metadata, 'robots'> =>
  when && !shouldBlockCrawlers(false)
    ? { robots: { index: false, follow } }
    : {};

/**
 * True when search engines are not pointed to `locale`'s landing pages
 * (Landing Pages tab, "Languages for search engines"): those pages get
 * `noindex, nofollow` and no hreflang.
 */
export const isUnindexedLocale = (appConfig: AppConfig, locale: string) =>
  !appConfig.landingPages.indexedLocales.includes(locale);

/**
 * Metadata of a landing page or topic hub: canonical and hreflang on the
 * canonical host, `noindex` for a refined variant (which points to the plain
 * page), `noindex, nofollow` in a locale search engines are not pointed to,
 * Open Graph.
 */
export function landingMetadata({
  appConfig,
  origin,
  locale,
  alternates,
  searchParams,
  title,
  description,
  noindex = false,
}: {
  appConfig: AppConfig;
  /** A page coverage keeps out of search engines. */
  noindex?: boolean;
  origin: string;
  locale: string;
  /** Locale → current path without prefix. */
  alternates: Record<string, string>;
  searchParams: RawParams;
  title: string;
  description?: string;
}): Metadata {
  const refined = isRefinedRequest(searchParams);
  const { canonical, languages } = landingAlternates({
    origin,
    locale,
    defaultLocale: appConfig.i18n.defaultLocale,
    alternates,
    page: refined ? 1 : requestedPage(searchParams),
    indexedLocales: appConfig.landingPages.indexedLocales,
  });
  const unindexed = isUnindexedLocale(appConfig, locale);
  return {
    title,
    description,
    alternates: { canonical, languages },
    ...(unindexed
      ? noindexWhen(true, { follow: false })
      : noindexWhen(refined || noindex)),
    openGraph: {
      title,
      description,
      url: canonical,
      type: 'website',
      images: appConfig.brand.openGraphUrl
        ? [{ url: appConfig.brand.openGraphUrl }]
        : undefined,
    },
  };
}
