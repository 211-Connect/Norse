import { createHash } from 'node:crypto';

import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { sendDevAccessCode } from '@/lib/cms/dev-access';
import { getTenantByHost } from '@/lib/cms/tenants';
import { normalizeEmail } from '@/lib/dev-access/allowed';
import { createDevAccessCode, storeDevAccessCode } from '@/lib/dev-access/code';
import { DEV_ACCESS_MAX_CODES_PER_EMAIL } from '@/lib/dev-access/config';
import {
  devAccessError,
  devAccessRouteContext,
  overLimit,
} from '@/lib/dev-access/route-context';
import { createLogger } from '@/lib/logger';

const log = createLogger('dev-access');

/**
 * `{ "email": "…" }` → emails a code when the address is a CMS user of this
 * host's tenant (docs/dev-access-gate.md). The answer is the same `{ ok }`
 * whether or not a code was sent, so the form tells nobody who has access.
 */
export async function POST(request: NextRequest) {
  const context = await devAccessRouteContext(request);
  if (context instanceof NextResponse) return context;
  const { secret, host } = context;

  const body: unknown = await request.json().catch(() => null);
  const email = normalizeEmail(
    body && typeof body === 'object' && 'email' in body
      ? body.email
      : undefined,
  );
  if (!email) return devAccessError('invalid_request', 400);

  const emailKey = createHash('sha256')
    .update(email)
    .digest('hex')
    .slice(0, 32);
  const limited = await overLimit(
    `dev_access:email:${host}:${emailKey}`,
    DEV_ACCESS_MAX_CODES_PER_EMAIL,
  );
  if (limited) return limited;

  try {
    const tenant = await getTenantByHost(host);
    if (!tenant) {
      log.warn(
        { event: 'dev_access_unknown_host', host },
        'Dev access code asked for on a host with no tenant',
      );
      return NextResponse.json({ ok: true });
    }

    const code = createDevAccessCode();
    const { sent } = await sendDevAccessCode({
      tenantId: String(tenant.id),
      host,
      email,
      code,
    });
    if (sent) await storeDevAccessCode({ host, email, code, secret });
  } catch (error) {
    log.error(
      { event: 'dev_access_code_failed', host, err: error },
      'Could not send a dev access code',
    );
    return devAccessError('unavailable', 503);
  }

  return NextResponse.json({ ok: true });
}
