import type { TaskConfig } from 'payload';

import { checkReadyMadeGuides as run } from '../services/guidesReadyMade';
import {
  CHECK_READY_MADE_GUIDES_TASK,
  GUIDES_QUEUE,
} from '../services/guidesReadyMadeTask';

/**
 * Works out which ready-made guides have places and keeps them made, and
 * stores the area lookup (docs/guides.md, "Ready-made guides"). Nightly for
 * every tenant with guides on; queued for one tenant after a guide template
 * or Resource Directory save.
 */
export const checkReadyMadeGuides: TaskConfig<'checkReadyMadeGuides'> = {
  slug: CHECK_READY_MADE_GUIDES_TASK,
  retries: 0,
  schedule: [
    // After the landing pages warm-up (03:30), outside visitor peaks.
    { cron: '0 4 * * *', queue: GUIDES_QUEUE },
  ],
  inputSchema: [
    { name: 'tenantId', type: 'text' },
    // After a save: reuse made guides, search only new or expired pairs.
    { name: 'cached', type: 'checkbox' },
  ],
  outputSchema: [
    { name: 'tenants', type: 'number', required: true },
    { name: 'pairs', type: 'number', required: true },
    { name: 'ready', type: 'number', required: true },
    { name: 'failed', type: 'number', required: true },
  ],
  handler: async ({ input }) => ({
    output: await run(input?.tenantId, Boolean(input?.cached)),
  }),
};
