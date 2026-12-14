import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { normalizeEmail } from '@/lib/dev-access/allowed';
import { checkDevAccessCode } from '@/lib/dev-access/code';
import {
  DEV_ACCESS_COOKIE,
  DEV_ACCESS_GRANT_MAX_AGE_SECONDS,
} from '@/lib/dev-access/config';
import { signDevAccessGrant } from '@/lib/dev-access/grant';
import {
  devAccessError,
  devAccessRouteContext,
} from '@/lib/dev-access/route-context';
import { createLogger } from '@/lib/logger';

const log = createLogger('dev-access');

/**
 * `{ "email": "…", "code": "123456" }` → sets the grant cookie when the code
 * is the one emailed for this host (docs/dev-access-gate.md).
 */
export async function POST(request: NextRequest) {
  const context = await devAccessRouteContext(request);
  if (context instanceof NextResponse) return context;
  const { secret, host } = context;

  const body: unknown = await request.json().catch(() => null);
  const fields =
    body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const email = normalizeEmail(fields.email);
  const code = typeof fields.code === 'string' ? fields.code.trim() : '';
  if (!email || !/^\d{6}$/.test(code)) {
    return devAccessError('invalid_code', 400);
  }

  const result = await checkDevAccessCode({ host, email, code, secret });
  if (result !== 'ok') {
    log.info(
      { event: 'dev_access_code_rejected', host, result },
      'Dev access code rejected',
    );
    // A new code does not help until the wrong-guess count expires.
    return result === 'too_many_attempts'
      ? devAccessError('rate_limited', 429)
      : devAccessError('invalid_code', 400);
  }

  const expiresAt =
    Math.floor(Date.now() / 1000) + DEV_ACCESS_GRANT_MAX_AGE_SECONDS;
  const response = NextResponse.json({ ok: true });
  response.cookies.set(
    DEV_ACCESS_COOKIE,
    signDevAccessGrant({ email, host, expiresAt }, secret),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: DEV_ACCESS_GRANT_MAX_AGE_SECONDS,
    },
  );
  log.info({ event: 'dev_access_granted', host }, 'Dev access granted');
  return response;
}
