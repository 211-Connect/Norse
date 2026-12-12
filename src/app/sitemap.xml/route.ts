import { sitemapIndexXml } from '@/app/(app)/features/landing-pages/lib/xmlSitemap';
import {
  SITEMAP_HEADERS,
  getSitemapIndex,
} from '@/app/(app)/features/landing-pages/server/sitemaps';

export const dynamic = 'force-dynamic';

/**
 * The host's sitemap index: landing files (docs/landing-pages.md,
 * "Sitemaps") and resource files (docs/resource-sitemap.md).
 */
export async function GET() {
  const index = await getSitemapIndex();
  if (!index) return new Response('Not found', { status: 404 });
  return new Response(sitemapIndexXml(index.files), {
    headers: SITEMAP_HEADERS,
  });
}
