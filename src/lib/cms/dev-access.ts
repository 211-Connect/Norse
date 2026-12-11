import type {
  DevAccessCodeOutcome,
  DevAccessCodeRequest,
} from '@/payload/services/devAccessCode';

import { cmsRequest } from './client';
import { isCmsRemote } from './config';

/** Sending through SendGrid can take a few seconds. */
const SEND_CODE_TIMEOUT_MS = 15_000;

/**
 * The CMS emails a dev access code when the address is a CMS user of the
 * tenant (docs/dev-access-gate.md).
 */
export async function sendDevAccessCode(
  request: DevAccessCodeRequest,
): Promise<DevAccessCodeOutcome> {
  // Dropped from the public app's build (see ./tenants.ts).
  if (process.env.NORSE_BUILD !== 'app') {
    if (!isCmsRemote()) {
      const { sendDevAccessCode: sendInProcess } =
        await import('@/payload/services/devAccessCode');
      return sendInProcess(request);
    }
  }

  return cmsRequest<DevAccessCodeOutcome>('dev-access/send-code', {
    method: 'POST',
    body: request,
    timeoutMs: SEND_CODE_TIMEOUT_MS,
  });
}
