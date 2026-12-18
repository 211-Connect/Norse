import { notFound } from 'next/navigation';
import { cache } from 'react';

import { getAppConfigWithoutHost } from '@/app/(app)/shared/utils/appConfig';

import { getGuideSitemapGroups } from '../../guides/server/guide-page-data';
import { htmlSitemapTopics } from '../lib/htmlSitemap';
import { indexedLandingLocales } from '../lib/seo';
import { loadLandingStrings } from '../lib/strings';
import { getLandingSitemap } from './landing-data';
import { landingOrigin, servesLandingPages } from './landing-page-data';

/**
 * The locale's HTML sitemap data: the landing pages, from the cached page
 * list (`getLandingSitemap`, keyed on the landing-pages version), and the
 * ready-made guide pages (docs/guides.md, "Guide pages"). A locale search
 * engines are not pointed to (Landing Pages tab, "Languages for search
 * engines"), or one with no pages of its own, lists the pages of a locale
 * they are, the default first (`linkLocale`), so the footer link never leads
 * to a 404; that variant is `noindex`. 404 when the host has neither landing
 * pages nor guides.
 */
export const getHtmlSitemap = cache(async (locale: string) => {
  const appConfig = await getAppConfigWithoutHost(locale);
  const landing = servesLandingPages(appConfig);
  const guidesOn = appConfig.guides.enabled && !appConfig.noindex;
  if (!landing && !guidesOn) notFound();
  const { defaultLocale } = appConfig.i18n;
  const [sitemap, origin] = await Promise.all([
    landing ? getLandingSitemap(appConfig.tenantId) : null,
    landingOrigin(appConfig),
  ]);
  const topicsIn = async (linkLocale: string) =>
    sitemap
      ? htmlSitemapTopics(sitemap, {
          locale: linkLocale,
          defaultLocale,
          regionStrings: (await loadLandingStrings(linkLocale)).region,
        })
      : [];
  const indexed = indexedLandingLocales(
    appConfig.landingPages.indexedLocales,
    defaultLocale,
  );
  // This locale's pages when search engines are pointed to it; else those
  // of a locale they are (the default first), else the default locale's.
  const candidates = [
    ...new Set([
      ...(indexed.includes(locale) ? [locale] : []),
      ...[defaultLocale, ...indexed].filter((l) => indexed.includes(l)),
      defaultLocale,
    ]),
  ];
  let linkLocale = candidates[0];
  let topics: Awaited<ReturnType<typeof topicsIn>> = [];
  for (const candidate of candidates) {
    topics = await topicsIn(candidate);
    if (topics.length > 0) {
      linkLocale = candidate;
      break;
    }
  }
  const guides = guidesOn
    ? await getGuideSitemapGroups(appConfig, linkLocale)
    : [];
  if (topics.length === 0 && !guidesOn) notFound();
  return { appConfig, sitemap, topics, guides, origin, linkLocale };
});
