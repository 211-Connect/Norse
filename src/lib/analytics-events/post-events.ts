import { API_URL } from '@/app/(app)/shared/lib/constants';
import { FetchError } from '@/app/(app)/shared/lib/fetchError';
import { fetchWrapper } from '@/app/(app)/shared/lib/fetchWrapper';
import { getApiHeaders } from '@/lib/api';
import { createLogger } from '@/lib/logger';

import type { ForwardedBrowserEvent } from './browser-events';
import type { SearchCacheHitEvent } from './search-cache-hit';

const log = createLogger('analytics-events');

/** Every event Norse posts itself (docs/analytics-events.md). */
export type NorseAnalyticsEvent = SearchCacheHitEvent | ForwardedBrowserEvent;

/** How long the post may take before it is abandoned (and logged). */
const POST_TIMEOUT_MS = 5_000;

/** Most problems of a rejected batch written to the log. */
const LOGGED_PROBLEMS_MAX = 10;

/**
 * POST /analytics/v2/events (Norse-API ISS-2926): cache-hit searches and browser events (ISS-3172). One
 * try, a failure is only logged: a repeat would get a new `ts` and be stored twice. Never throws.
 */
export async function postAnalyticsEvents(
  tenantId: string,
  events: NorseAnalyticsEvent[],
): Promise<void> {
  try {
    const response = await fetchWrapper<Response>(
      `${API_URL}/analytics/v2/events`,
      {
        method: 'POST',
        headers: {
          ...(await getApiHeaders(tenantId)),
          'content-type': 'application/json',
        },
        body: { events },
        // 202 with `{ rejected }`, read below.
        parseResponse: false,
        telemetry: { dependency: 'norse_api', operation: 'analytics' },
        // Runs in `after()`: a hung call must not keep the request open.
        signal: AbortSignal.timeout(POST_TIMEOUT_MS),
      },
    );
    if (!response) {
      log.warn({ tenantId }, 'Analytics events not posted: no response');
      return;
    }
    // Norse-API keeps the good events of a batch and lists the ones it left out: a bug in Norse.
    const rejected = problemsOf({
      message: (await response.json().catch(() => null))?.rejected,
    });
    if (rejected?.length) {
      log.warn(
        { tenantId, problems: rejected },
        'Analytics events left out by Norse-API',
      );
    }
  } catch (error) {
    const response = error instanceof FetchError ? error.response : undefined;
    log.warn(
      {
        tenantId,
        errName: error instanceof Error ? error.name : typeof error,
        status: response?.status,
        // A 400 (no event kept its contract) lists the broken fields (`events[i].field: message`), never
        // their values: a bug in Norse.
        ...(response?.status === 400 && {
          problems: problemsOf(response.data),
        }),
      },
      'Analytics events rejected by Norse-API',
    );
  }
}

function problemsOf(data: unknown): string[] | undefined {
  const message = (data as { message?: unknown } | undefined)?.message;
  if (!Array.isArray(message)) return undefined;
  return message
    .filter((item): item is string => typeof item === 'string')
    .slice(0, LOGGED_PROBLEMS_MAX);
}
