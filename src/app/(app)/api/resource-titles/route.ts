import { NextRequest, NextResponse } from 'next/server';

import { API_URL } from '@/app/(app)/shared/lib/constants';
import { getApiHeaders } from '@/lib/api';
import { guardRoute } from '@/lib/public-endpoint';
import { acceptedIds, MAX_RESOURCE_IDS } from '@/lib/public-endpoint/ids';
import { trackDependency } from '@/lib/telemetry/dependency';

/**
 * Names of resources by id. The tenant is the request host's; a `tenantId`
 * in the body must match it (docs/public-endpoint-protection.md).
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const ids = acceptedIds(body?.ids, MAX_RESOURCE_IDS);

  if (!ids?.length) {
    return NextResponse.json(
      {
        error: `ids must be a non-empty array of at most ${MAX_RESOURCE_IDS} strings`,
      },
      { status: 400 },
    );
  }

  const guard = await guardRoute({
    endpoint: 'resource_titles',
    access: ['resource-detail'],
    clientTenantId: body?.tenantId,
    limit: 'resources',
    arcjetPath: '/api/resource-titles',
    method: 'POST',
  });
  if (guard instanceof Response) return guard;
  const { tenantId } = guard;

  if (!API_URL) {
    return NextResponse.json(
      { error: 'API_URL is not configured' },
      { status: 500 },
    );
  }

  const upstream = await trackDependency(
    'norse_api',
    'resource_titles',
    async () =>
      fetch(`${API_URL}/resource/titles`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(await getApiHeaders(tenantId)),
        },
        body: JSON.stringify({ ids }),
      }),
  );

  if (!upstream.ok) {
    return NextResponse.json(
      { error: 'Titles unavailable' },
      { status: upstream.status === 400 ? 400 : 502 },
    );
  }

  const data = await upstream.json();
  return NextResponse.json(data);
}
