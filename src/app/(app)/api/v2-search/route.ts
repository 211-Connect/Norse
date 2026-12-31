import { NextRequest } from 'next/server';

import { handleV2SearchRequest } from '@/app/(app)/features/search/v2/v2-search-handler';
import { API_URL } from '@/app/(app)/shared/lib/constants';
import { getAppConfigWithoutHost } from '@/app/(app)/shared/utils/appConfig';
import { getTenantApiKey } from '@/lib/api/getTenantApiKey';
import { isRouteDenied } from '@/lib/arcjet-page';
import { guardRoute } from '@/lib/public-endpoint';
import { instrumentedApiFetch } from '@/lib/telemetry/api-fetch';

export async function GET(request: NextRequest) {
  // The handler asks Arcjet itself (`isDenied`), after the login wall.
  const guard = await guardRoute({
    endpoint: 'v2_search',
    access: ['search-results'],
  });
  if (guard instanceof Response) return guard;

  return handleV2SearchRequest(request, {
    fetch: instrumentedApiFetch('v2-search'),
    getConfig: getAppConfigWithoutHost,
    getApiKey: getTenantApiKey,
    apiUrl: API_URL,
    isDenied: () => isRouteDenied('/api/v2-search'),
  });
}
