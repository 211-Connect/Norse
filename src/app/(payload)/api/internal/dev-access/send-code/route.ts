import { internalRoute } from '@/lib/cms/internal-route';
import {
  type DevAccessCodeRequest,
  sendDevAccessCode,
} from '@/payload/services/devAccessCode';

/**
 * POST DevAccessCodeRequest → `{ sent }`: emails the dev access code when
 * the address is a CMS user of the tenant (docs/dev-access-gate.md). The
 * public app has already checked its request limits.
 */
export const POST = internalRoute(async (request) => {
  const body = (await request
    .json()
    .catch(() => null)) as DevAccessCodeRequest | null;

  if (
    typeof body?.tenantId !== 'string' ||
    typeof body?.host !== 'string' ||
    typeof body?.email !== 'string' ||
    typeof body?.code !== 'string' ||
    !/^\d{6}$/.test(body.code)
  ) {
    return Response.json({ error: 'Invalid request' }, { status: 400 });
  }

  return sendDevAccessCode(body);
});
