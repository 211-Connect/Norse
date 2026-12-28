import { headers } from 'next/headers';

import { searchNavHeaders } from '@/app/(app)/shared/lib/nav-from/nav-from';
import {
  analyticsContextHeaders,
  userCoordsHeaders,
} from '@/lib/analytics-context/context-headers';
import {
  type BotVerdictHeader,
  SURFACE_REQUEST_HEADER,
} from '@/lib/analytics-context/context';
import { normalizeUuidV7 } from '@/lib/analytics-events/search-cache-hit';

export type V2NavFrom = { searchId?: string; refinementType?: string };

const SHARED_CACHE_STATUS = /^(hit|stale|updating|revalidated)$/i;

/** Empty unless the request is a page load or a page call that names its surface. */
export async function v2VisitorHeaders(
  tenantId: string,
  locale: string,
  navFrom: V2NavFrom | undefined,
  botVerdict?: BotVerdictHeader,
): Promise<Record<string, string>> {
  try {
    if (!(await headers()).get(SURFACE_REQUEST_HEADER)) return {};
  } catch {
    return {};
  }
  return {
    ...(await analyticsContextHeaders(tenantId, locale)),
    ...(await userCoordsHeaders()),
    ...searchNavHeaders(navFrom?.searchId, navFrom?.refinementType),
    ...(botVerdict && { 'x-bot-verdict': botVerdict }),
  };
}

/** A shared cache replays the `x-search-id` of whoever filled it, so that one is dropped. */
export function ownSearchIdOf(upstream: Headers): string | undefined {
  if (SHARED_CACHE_STATUS.test(upstream.get('cf-cache-status') ?? '')) return;
  if (Number(upstream.get('age')) > 0) return;
  return normalizeUuidV7(upstream.get('x-search-id'));
}
