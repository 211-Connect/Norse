import { shouldBlockCrawlers } from '@/app/(app)/shared/utils/shouldBlockCrawlers';
import { getAppConfigWithoutHost } from '@/app/(app)/shared/utils/appConfig';
import { getNorseRole, servesPath } from '@/lib/norse-role';
import { type AppConfig } from '@/types/appConfig';

import { getGuideSitemapEntries } from '../../guides/server/guide-page-data';

import {
  type ResourceSitemapManifest,
  resourceSitemapIndexFiles,
} from '../../resource-sitemap/lib/resourceSitemap';
import { getResourceSitemapManifest } from '../../resource-sitemap/server/resource-sitemap-data';
import {
  type SitemapIndexFile,
  type SitemapUrl,
  landingSitemapIndexFiles,
  landingSitemapUrls,
} from '../lib/xmlSitemap';
import { getLandingSitemap } from './landing-data';
import { landingOrigin, servesLandingPages } from './landing-page-data';

/**
 * The request host's app config and sitemap origin when it may serve XML
 * sitemaps at all: not the CMS role, and search engines may index it
 * (`shouldBlockCrawlers`: the deployment allows them and the tenant is not
 * `noindex`). `/sitemap.xml` and `/sitemaps/*` skip the proxy (like
 * `robots.txt`), so the role is checked here.
 */
async function sitemapContext(): Promise<{
  appConfig: AppConfig;
  origin: string;
} | null> {
  if (!servesPath(getNorseRole(), '/sitemap.xml')) return null;
  // Any locale reads the tenant's flags; the paths carry their own.
  const appConfig = await getAppConfigWithoutHost('en');
  if (shouldBlockCrawlers(appConfig.noindex ?? false)) return null;
  return { appConfig, origin: await landingOrigin(appConfig) };
}

/**
 * The host's landing-page sitemap URLs and origin, or null when it serves
 * none: the landing-pages flag is off or it has no live page. The page list
 * is cached under the tenant's landing-pages version (`getLandingSitemap`);
 * the XML is built from it per request.
 */
export async function getSitemapUrls(): Promise<{
  origin: string;
  urls: SitemapUrl[];
} | null> {
  const context = await sitemapContext();
  if (!context || !servesLandingPages(context.appConfig)) return null;
  const { appConfig, origin } = context;
  const sitemap = await getLandingSitemap(appConfig.tenantId);
  const urls = landingSitemapUrls(sitemap, {
    origin,
    defaultLocale: appConfig.i18n.defaultLocale,
    indexedLocales: appConfig.landingPages.indexedLocales,
  });
  return urls.length > 0 ? { origin, urls } : null;
}

/**
 * The host's ready-made guide page URLs (docs/guides.md, "Guide pages"), or
 * null when it has none. Independent of the landing-pages flag; the locales
 * are the landing pages' "Languages for search engines".
 */
export async function getGuideSitemapUrls(): Promise<{
  origin: string;
  urls: SitemapUrl[];
} | null> {
  const context = await sitemapContext();
  if (!context) return null;
  const { appConfig, origin } = context;
  const guides = await getGuideSitemapEntries(appConfig);
  if (!guides) return null;
  const urls = landingSitemapUrls(
    {
      entries: guides.entries.map(({ guideId, areaId, paths }) => ({
        id: `${guideId}:${areaId}`,
        paths,
        lastModified: guides.lastModified,
      })),
    },
    {
      origin,
      defaultLocale: appConfig.i18n.defaultLocale,
      indexedLocales: appConfig.landingPages.indexedLocales,
    },
  );
  return urls.length > 0 ? { origin, urls } : null;
}

/**
 * The host's resource sitemap (docs/resource-sitemap.md), or null when it
 * has none yet. Independent of the landing-pages flag.
 */
export async function getResourceSitemap(): Promise<{
  origin: string;
  tenantId: string;
  manifest: ResourceSitemapManifest;
} | null> {
  const context = await sitemapContext();
  if (!context) return null;
  const { tenantId } = context.appConfig;
  const manifest = await getResourceSitemapManifest(tenantId);
  if (!manifest || manifest.files.length === 0) return null;
  return { origin: context.origin, tenantId, manifest };
}

/**
 * `/sitemap.xml`'s files: the landing files, the guide files, then the
 * resource files; null when the host has none.
 */
export async function getSitemapIndex(): Promise<{
  origin: string;
  files: SitemapIndexFile[];
} | null> {
  const [landing, guides, resources] = await Promise.all([
    getSitemapUrls(),
    getGuideSitemapUrls(),
    getResourceSitemap(),
  ]);
  const origin = landing?.origin ?? guides?.origin ?? resources?.origin;
  if (!origin) return null;
  return {
    origin,
    files: [
      ...(landing ? landingSitemapIndexFiles(landing.urls, origin) : []),
      ...(guides
        ? landingSitemapIndexFiles(guides.urls, origin, 'guides')
        : []),
      ...(resources
        ? resourceSitemapIndexFiles(resources.manifest, origin)
        : []),
    ],
  };
}

export const SITEMAP_HEADERS = {
  'Content-Type': 'application/xml; charset=utf-8',
  // Six hours: sitemaps change only on Apply changes, an admin edit or the
  // nightly resource refresh, and crawlers read them rarely; a shared cache
  // in front then answers repeat reads without rebuilding the XML.
  'Cache-Control': 'public, max-age=21600',
};
