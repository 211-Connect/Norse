import { notFound } from 'next/navigation';
import { cache } from 'react';

import { getAppConfigWithoutHost } from '@/app/(app)/shared/utils/appConfig';

import { htmlSitemapTopics } from '../lib/htmlSitemap';
import { loadLandingStrings } from '../lib/strings';
import { getLandingSitemap } from './landing-data';
import { landingOrigin, servesLandingPages } from './landing-page-data';

/**
 * The locale's HTML sitemap data, from the cached page list
 * (`getLandingSitemap`, keyed on the landing-pages version). A locale search
 * engines are not pointed to (Landing Pages tab, "Languages for search
 * engines"), or one with no pages of its own, lists the pages of a locale
 * they are, the default first (`linkLocale`), so the footer link never leads
 * to a 404; that variant is `noindex`. 404 when the host serves no landing
 * pages or has none at all.
 */
export const getHtmlSitemap = cache(async (locale: string) => {
  const appConfig = await getAppConfigWithoutHost(locale);
  if (!servesLandingPages(appConfig)) notFound();
  const { defaultLocale } = appConfig.i18n;
  const [sitemap, origin] = await Promise.all([
    getLandingSitemap(appConfig.tenantId),
    landingOrigin(appConfig),
  ]);
  const topicsIn = async (linkLocale: string) =>
    htmlSitemapTopics(sitemap, {
      locale: linkLocale,
      defaultLocale,
      regionStrings: (await loadLandingStrings(linkLocale)).region,
    });
  const indexed = appConfig.landingPages.indexedLocales;
  // This locale's pages when search engines are pointed to it; else those
  // of a locale they are (the default first), else the default locale's.
  const candidates = [
    ...new Set([
      ...(indexed.includes(locale) ? [locale] : []),
      ...[defaultLocale, ...indexed].filter((l) => indexed.includes(l)),
      defaultLocale,
    ]),
  ];
  let linkLocale = locale;
  let topics: Awaited<ReturnType<typeof topicsIn>> = [];
  for (const candidate of candidates) {
    topics = await topicsIn(candidate);
    if (topics.length > 0) {
      linkLocale = candidate;
      break;
    }
  }
  if (topics.length === 0) notFound();
  return { appConfig, sitemap, topics, origin, linkLocale };
});
