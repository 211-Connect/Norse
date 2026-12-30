import { API_URL } from '@/app/(app)/shared/lib/constants';
import { getTenantApiKey } from '@/lib/api/getTenantApiKey';
import { instrumentedApiFetch } from '@/lib/telemetry/api-fetch';
import { createLogger } from '@/lib/logger';
import {
  analyticsContextHeaders,
  userCoordsHeaders,
} from '@/lib/analytics-context/context-headers';
import {
  searchNavHeaders,
  type RefinementNavFrom,
} from '@/app/(app)/shared/lib/nav-from/nav-from';

import type { AreaSettingsSource } from '../utils/area-settings';
import type { GroupingSource } from './v2-grouping';
import { v2BodyOf, withSearchId, type V2Response } from './v2-contract';
import {
  buildV2Headers,
  buildV2Url,
  V2_SEARCH_ID_HEADER,
  withLocale,
} from './v2-request';
import { recordV2Search, type V2SearchSettings } from './v2-telemetry';

const log = createLogger('v2-server');

const TIMEOUT_MS = 6000;

const DEPS = {
  apiUrl: API_URL,
  fetch: instrumentedApiFetch('v2-search') as typeof fetch,
  getApiKey: getTenantApiKey,
  contextHeaders: analyticsContextHeaders,
  coordsHeaders: userCoordsHeaders,
};

export async function fetchV2Server(
  incoming: Pick<URLSearchParams, 'get' | 'entries'>,
  tenantId: string,

  locale?: string,

  areaSettings?:
    (AreaSettingsSource & V2SearchSettings & GroupingSource) | null,

  /** The page change or refinement this search follows (docs/nav-from.md). */
  navFrom?: RefinementNavFrom,

  /** False: render the results, but leave the `search` event to the browser (`serverRecordsSearch`). */
  visitor = true,

  deps: typeof DEPS = DEPS,
): Promise<V2Response | null> {
  if (!deps.apiUrl) return null;
  try {
    const res = await deps.fetch(
      buildV2Url(
        deps.apiUrl,
        withLocale(incoming, locale),
        tenantId,
        areaSettings,
      ),
      {
        headers: {
          ...buildV2Headers(await deps.getApiKey(tenantId)),
          // The search page's own search, which the visitor sees: Norse-API records its `search` event
          // (docs/analytics-context-headers.md). Per visitor, so never part of a cache key.
          ...(visitor && {
            ...(await deps.contextHeaders(tenantId, locale ?? 'en')),
            ...(await deps.coordsHeaders()),
            ...searchNavHeaders(navFrom?.searchId, navFrom?.refinementType),
          }),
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
    if (!usable) return null;
    return visitor
      ? withSearchId(usable, res.headers.get(V2_SEARCH_ID_HEADER))
      : { ...usable, background: true };
  } catch (err) {
    log.warn({ err }, 'v2 search failed on the server');
    recordV2Search(null, incoming, areaSettings);
    return null;
  }
}
