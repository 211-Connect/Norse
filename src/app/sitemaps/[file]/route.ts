import {
  guidesSitemapNumber,
  landingSitemapNumber,
  sitemapPage,
  urlsetXml,
} from '@/app/(app)/features/landing-pages/lib/xmlSitemap';
import {
  SITEMAP_HEADERS,
  getGuideSitemapUrls,
  getResourceSitemap,
  getSitemapUrls,
} from '@/app/(app)/features/landing-pages/server/sitemaps';
import {
  resourceSitemapNumber,
  resourceUrlsetXml,
} from '@/app/(app)/features/resource-sitemap/lib/resourceSitemap';
import { getResourceSitemapFile } from '@/app/(app)/features/resource-sitemap/server/resource-sitemap-data';

export const dynamic = 'force-dynamic';

const notFound = () => new Response('Not found', { status: 404 });

/** `/sitemaps/landing-{n}.xml` (docs/landing-pages.md, "Sitemaps"). */
async function landingFile(n: number): Promise<Response> {
  const sitemap = await getSitemapUrls();
  const urls = sitemap ? sitemapPage(sitemap.urls, n) : [];
  if (urls.length === 0) return notFound();
  return new Response(urlsetXml(urls), { headers: SITEMAP_HEADERS });
}

/** `/sitemaps/guides-{n}.xml` (docs/guides.md, "Guide pages"). */
async function guidesFile(n: number): Promise<Response> {
  const sitemap = await getGuideSitemapUrls();
  const urls = sitemap ? sitemapPage(sitemap.urls, n) : [];
  if (urls.length === 0) return notFound();
  return new Response(urlsetXml(urls), { headers: SITEMAP_HEADERS });
}

/** `/sitemaps/resources-{n}.xml` (docs/resource-sitemap.md). */
async function resourceFile(n: number): Promise<Response> {
  const sitemap = await getResourceSitemap();
  const entries = sitemap
    ? await getResourceSitemapFile(sitemap.tenantId, sitemap.manifest, n)
    : null;
  if (!sitemap || !entries?.length) return notFound();
  return new Response(resourceUrlsetXml(entries, sitemap.origin), {
    headers: SITEMAP_HEADERS,
  });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const { file } = await params;
  const landing = landingSitemapNumber(file);
  if (landing) return landingFile(landing);
  const guides = guidesSitemapNumber(file);
  if (guides) return guidesFile(guides);
  const resources = resourceSitemapNumber(file);
  if (resources) return resourceFile(resources);
  return notFound();
}
