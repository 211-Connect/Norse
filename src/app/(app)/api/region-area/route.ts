import { NextRequest, NextResponse } from 'next/server';

import { getRegionArea } from '@/app/(app)/shared/services/region-area-service';
import { guardRoute } from '@/lib/public-endpoint';
import { areaDistance, isRegionId } from '@/types/areaSearch';
import { isValidLocale } from '@/payload/i18n/locales';

/** Boundaries change only when the regions index is reseeded. */
const BROWSER_CACHE_SECONDS = 24 * 60 * 60;

/**
 * The outline of the area a search is filtered to (`region` in the `/search`
 * URL) and, with `distance`, the outline grown by that many miles, fetched by
 * the search map. The tenant comes from the host, never the query. See
 * docs/area-search.md.
 */
export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id') ?? '';
  const locale = request.nextUrl.searchParams.get('locale') ?? '';
  // Out of range or not a number: the outline only, like the search itself.
  const distance = areaDistance(request.nextUrl.searchParams.get('distance'));

  if (!isRegionId(id)) {
    return NextResponse.json({ error: 'Invalid region' }, { status: 400 });
  }
  if (!isValidLocale(locale)) {
    return NextResponse.json({ error: 'Invalid locale' }, { status: 400 });
  }

  // Not sent to Arcjet: an outline holds no directory data, and the call
  // would use up the per-IP limit the search pages share.
  const guard = await guardRoute({
    endpoint: 'region_area',
    access: ['search-results'],
    limit: 'region',
  });
  if (guard instanceof Response) return guard;

  const area = await getRegionArea(id, guard.tenantId, distance);

  if (!area) {
    return NextResponse.json({ error: 'Region unavailable' }, { status: 502 });
  }

  return NextResponse.json(area, {
    headers: {
      // Private: the request is tenant-scoped by host, even if the shape is not.
      'Cache-Control': `private, max-age=${BROWSER_CACHE_SECONDS}`,
    },
  });
}
