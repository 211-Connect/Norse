import { API_URL } from '@/app/(app)/shared/lib/constants';
import { getTenantApiKey } from '@/lib/api/getTenantApiKey';
import { instrumentedApiFetch } from '@/lib/telemetry/api-fetch';
import { createLogger } from '@/lib/logger';

import type { AreaSettingsSource } from '../utils/area-settings';
import type { GroupingSource } from './v2-grouping';
import { v2BodyOf, type V2Response } from './v2-contract';
import { buildV2Headers, buildV2Url, withLocale } from './v2-request';
import { recordV2Search, type V2SearchSettings } from './v2-telemetry';
import {
  ownSearchIdOf,
  v2VisitorHeaders,
  type V2NavFrom,
} from './v2-visitor-headers';
import { DEFAULT_V2_LOCALE } from './v2-host-tenant';

const log = createLogger('v2-server');

const TIMEOUT_MS = 6000;

export async function fetchV2Server(
  incoming: Pick<URLSearchParams, 'get' | 'entries'>,
  tenantId: string,

  locale?: string,

  areaSettings?:
    (AreaSettingsSource & V2SearchSettings & GroupingSource) | null,
  navFrom?: V2NavFrom,
): Promise<V2Response | null> {
  if (!API_URL) return null;
  try {
    const res = await instrumentedApiFetch('v2-search')(
      buildV2Url(API_URL, withLocale(incoming, locale), tenantId, areaSettings),
      {
        headers: {
          ...buildV2Headers(await getTenantApiKey(tenantId)),
          ...(await v2VisitorHeaders(
            tenantId,
            locale || DEFAULT_V2_LOCALE,
            navFrom,
          )),
        },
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
    const usable = v2BodyOf(body);
    recordV2Search(usable, incoming, areaSettings);
    const searchId = ownSearchIdOf(res.headers);
    return usable && searchId ? { ...usable, search_id: searchId } : usable;
  } catch (err) {
    log.warn({ err }, 'v2 search failed on the server');
    recordV2Search(null, incoming, areaSettings);
    return null;
  }
}
