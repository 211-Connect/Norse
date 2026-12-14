import { NextRequest, NextResponse } from 'next/server';

import { handlePinsRequest } from '@/app/(app)/features/search/v2/v2-pins-handler';
import { API_URL } from '@/app/(app)/shared/lib/constants';
import { parsePinsQuery } from '@/app/(app)/shared/lib/search-params';
import { findResourcePins } from '@/app/(app)/shared/services/search-pins-service';
import { getAppConfigWithoutHost } from '@/app/(app)/shared/utils/appConfig';
import { getTenantApiKey } from '@/lib/api/getTenantApiKey';
import { isRouteDenied } from '@/lib/arcjet-page';
import { createLogger } from '@/lib/logger';
import { instrumentedApiFetch } from '@/lib/telemetry/api-fetch';

const log = createLogger('search-pins');

/**
 * Every result's map pin for a search, fetched by the search map once the
 * list has rendered (see docs/map-pins.md). The tenant comes from the host,
 * never the query, so a request can only read the tenant it is sent to.
 */
export async function GET(request: NextRequest) {
  // Up to 10,000 locations a request: worth a scraper's while, so bots are stopped first.
  if (await isRouteDenied('/api/search-pins')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { status, body, headers } = await handlePinsRequest(request, {
    fetch: instrumentedApiFetch('v2-pins'),
    apiUrl: API_URL,
    getApiKey: getTenantApiKey,
    log,
    getConfig: getAppConfigWithoutHost,
    findV1Pins: findResourcePins,
    parseQuery: parsePinsQuery,
  });

  return NextResponse.json(body, { status, headers });
}
