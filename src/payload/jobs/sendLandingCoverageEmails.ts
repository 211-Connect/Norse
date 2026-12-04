import type { TaskConfig } from 'payload';

import { createLogger } from '@/lib/logger';

const log = createLogger('sendLandingCoverageEmails');

/**
 * Emails each Resource Directory's landing page coverage list
 * (docs/landing-pages.md, "Coverage email"). Payload's scheduler has no time
 * zone, so it runs hourly and only works at 04:00 America/New_York, after
 * the 03:30 count. Queue it with `{ force: true }` to send today's due
 * emails now; `lastSentAt` stops a second send on the same date.
 */
export const sendLandingCoverageEmails: TaskConfig<'sendLandingCoverageEmails'> =
  {
    slug: 'sendLandingCoverageEmails',
    retries: 0,
    schedule: [{ cron: '0 * * * *', queue: 'landingPages' }],
    inputSchema: [{ name: 'force', type: 'checkbox' }],
    outputSchema: [
      { name: 'ran', type: 'checkbox', required: true },
      { name: 'due', type: 'number', required: true },
      { name: 'sent', type: 'number', required: true },
      { name: 'failed', type: 'number', required: true },
    ],
    handler: async ({ input, req }) => {
      if (
        process.env.NODE_ENV === 'production' &&
        !process.env.SENDGRID_API_KEY
      ) {
        log.warn('SENDGRID_API_KEY is not set; no coverage emails');
        return { output: { ran: false, due: 0, sent: 0, failed: 0 } };
      }
      const { runCoverageEmails } =
        await import('@/payload/services/landingPagesCoverageEmail');
      return {
        output: await runCoverageEmails(req.payload, {
          force: Boolean(input?.force),
        }),
      };
    },
  };
