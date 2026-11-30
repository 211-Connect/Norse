import { API_URL } from '@/app/(app)/shared/lib/constants';
import { getTenantApiKey } from '@/lib/api/getTenantApiKey';
import { instrumentedApiFetch } from '@/lib/telemetry/api-fetch';
import { createLogger } from '@/lib/logger';

import type { AreaSettingsSource } from '../utils/area-settings';
import type { V2Response } from './v2-contract';
import { buildV2Headers, buildV2Url } from './v2-request';
import { recordV2Search, type V2SearchSettings } from './v2-telemetry';

const log = createLogger('v2-server');

const TIMEOUT_MS = 6000;

/**
 * Prototype: `GET /v2/search` from the server, for the first results in the HTML. Same helpers as
 * the page's route handler (`api/v2-search/route.ts`). Any failure returns null, and the page
 * renders its shell as before: no throw, no error page.
 */
export async function fetchV2Server(
  incoming: Pick<URLSearchParams, 'get'>,
  tenantId: string,
  /** The route's locale (`/es/search` is `es`), sent as it is. */
  locale?: string,
  /** The tenant's Payload area settings (`appConfig.search`). */
  areaSettings?: (AreaSettingsSource & V2SearchSettings) | null,
): Promise<V2Response | null> {
  if (!API_URL) return null;
  try {
    const res = await instrumentedApiFetch('v2-search')(
      buildV2Url(
        API_URL,
        {
          get: (key) =>
            key === 'locale' && locale ? locale : incoming.get(key),
        },
        tenantId,
        areaSettings,
      ),
      {
        headers: buildV2Headers(await getTenantApiKey(tenantId)),
        cache: 'no-store',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    if (!res.ok) {
      log.warn({ status: res.status }, 'v2 search failed on the server');
      recordV2Search(null, incoming, areaSettings);
      return null;
    }
    const body = (await res.json()) as V2Response;
    const usable = body?.search?.hits ? body : null;
    recordV2Search(usable, incoming, areaSettings);
    return usable;
  } catch (err) {
    log.warn({ err }, 'v2 search failed on the server');
    recordV2Search(null, incoming, areaSettings);
    return null;
  }
}
