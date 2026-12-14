import { mayOpenDevSite } from '@/lib/dev-access/allowed';
import {
  DEV_ACCESS_CODE_TTL_SECONDS,
  assertDevAccessCodesCanBeEmailed,
} from '@/lib/dev-access/config';
import { createLogger } from '@/lib/logger';
import { getPayloadSingleton } from '@/payload/getPayloadSingleton';

const log = createLogger('dev-access');

/** What the public app sends: the code it made and will check. */
export interface DevAccessCodeRequest {
  tenantId: string;
  /** Parsed host the code opens, named in the email. */
  host: string;
  /** Normalized (`normalizeEmail`). */
  email: string;
  code: string;
}

/** `sent` is false when the address is not a CMS user of the tenant. */
export interface DevAccessCodeOutcome {
  sent: boolean;
}

/**
 * Emails a dev access code (docs/dev-access-gate.md) to `email` when it
 * belongs to a CMS user who may open the tenant's dev site
 * (`mayOpenDevSite`). Runs in the CMS: Payload and SendGrid live there.
 */
export async function sendDevAccessCode({
  tenantId,
  host,
  email,
  code,
}: DevAccessCodeRequest): Promise<DevAccessCodeOutcome> {
  // Before the lookup, so a known and an unknown address fail alike.
  assertDevAccessCodesCanBeEmailed();

  const payload = await getPayloadSingleton();
  const {
    docs: [user],
  } = await payload.find({
    collection: 'users',
    where: { email: { equals: email } },
    limit: 1,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  });

  if (!user || !mayOpenDevSite(user, tenantId)) {
    log.info(
      { event: 'dev_access_code_refused', host, tenantId, known: !!user },
      'Dev access code not sent: not a CMS user of this tenant',
    );
    return { sent: false };
  }

  const safeHost = host.replace(/[^a-z0-9.:-]/gi, '');
  const minutes = Math.round(DEV_ACCESS_CODE_TTL_SECONDS / 60);
  await payload.sendEmail({
    to: email,
    subject: `${code} is your access code for ${host}`,
    text:
      `Your access code for ${host} is ${code}.\n\n` +
      `It works once, for ${minutes} minutes. If you did not ask for it, ignore this email.`,
    html:
      `<p style="font-family:Arial,sans-serif;font-size:15px;color:#1f2933">Your access code for <strong>${safeHost}</strong> is:</p>` +
      `<p style="font-family:Arial,sans-serif;font-size:28px;letter-spacing:6px;font-weight:bold;color:#1f2933">${code}</p>` +
      `<p style="font-family:Arial,sans-serif;font-size:13px;color:#616e7c">It works once, for ${minutes} minutes. If you did not ask for it, ignore this email.</p>`,
  });

  // Without SendGrid (local development only: see the check above) Payload
  // only logs that an email was attempted, so the code goes to the log.
  if (!process.env.SENDGRID_API_KEY) {
    log.info(
      { event: 'dev_access_code_not_emailed', host, email, code },
      'No email service: dev access code logged instead',
    );
  }

  log.info(
    { event: 'dev_access_code_sent', host, tenantId },
    'Dev access code sent',
  );
  return { sent: true };
}
