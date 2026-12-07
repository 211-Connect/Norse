import { API_URL } from '@/app/(app)/shared/lib/constants';
import { getTenantApiKey } from '@/lib/api/getTenantApiKey';
import { instrumentedApiFetch } from '@/lib/telemetry/api-fetch';
import { createLogger } from '@/lib/logger';

import type { AreaSettingsSource } from '../utils/area-settings';
import type { GroupingSource } from './v2-grouping';
import type { TownSource } from './v2-typed-town';
import { isV2Body, type V2Response } from './v2-contract';
import { buildV2Headers, buildV2Url } from './v2-request';
import { recordV2Search, type V2SearchSettings } from './v2-telemetry';

const log = createLogger('v2-server');

const TIMEOUT_MS = 6000;

export async function fetchV2Server(
  incoming: Pick<URLSearchParams, 'get'>,
  tenantId: string,

  locale?: string,

  areaSettings?:
    | (AreaSettingsSource & V2SearchSettings & GroupingSource & TownSource)
    | null,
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
    const body: unknown = await res.json();
    const usable = isV2Body(body) ? body : null;
    recordV2Search(usable, incoming, areaSettings);
    return usable;
  } catch (err) {
    log.warn({ err }, 'v2 search failed on the server');
    recordV2Search(null, incoming, areaSettings);
    return null;
  }
}
