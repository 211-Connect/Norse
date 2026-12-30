import { NextRequest } from 'next/server';

import { handleV2SearchRequest } from '@/app/(app)/features/search/v2/v2-search-handler';
import { API_URL } from '@/app/(app)/shared/lib/constants';
import { getAppConfigWithoutHost } from '@/app/(app)/shared/utils/appConfig';
import { getTenantApiKey } from '@/lib/api/getTenantApiKey';
import {
  analyticsContextHeaders,
  userCoordsHeaders,
} from '@/lib/analytics-context/context-headers';
import {
  type BotVerdictHeader,
  pageCallContextOf,
} from '@/lib/analytics-context/context';
import { routeBotDecision } from '@/lib/arcjet-page';
import { guardRoute } from '@/lib/public-endpoint';
import { instrumentedApiFetch } from '@/lib/telemetry/api-fetch';

export async function GET(request: NextRequest) {
  // The handler asks Arcjet itself (`isDenied`), after the login wall.
  const guard = await guardRoute({
    endpoint: 'v2_search',
    access: ['search-results'],
  });
  if (guard instanceof Response) return guard;

  let botVerdict: BotVerdictHeader | undefined;

  return handleV2SearchRequest(request, {
    fetch: instrumentedApiFetch('v2-search'),
    getConfig: getAppConfigWithoutHost,
    getApiKey: getTenantApiKey,
    apiUrl: API_URL,
    isDenied: async () => {
      const { denied, verdict } = await routeBotDecision('/api/v2-search');
      botVerdict = verdict;
      return denied;
    },
    // The proxy does not run on /api routes: surface, widget id and utm_source come from the calling page (Referer).
    analyticsHeaders: async (tenantId, locale) => ({
      ...(await analyticsContextHeaders(
        tenantId,
        locale,
        pageCallContextOf(
          request.headers.get('referer'),
          request.headers.get('host') ?? '',
        ),
      )),
      ...(await userCoordsHeaders()),
      ...(botVerdict && { 'x-bot-verdict': botVerdict }),
    }),
  });
}
