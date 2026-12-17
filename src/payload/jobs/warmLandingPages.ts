import type { TaskConfig } from 'payload';

import {
  WARM_LANDING_PAGES_TASK,
  warmLandingPages as run,
} from '../services/landingPagesWarmup';

/**
 * Counts live landing pages and warms their first page of results in Redis
 * (docs/landing-pages.md, "Warm-up and count job"). Nightly for every
 * tenant with landing pages on, a slice of each tenant's pages; queued for
 * one tenant after each generation run (its new pages) and by Recount
 * results (every page).
 */
export const warmLandingPages: TaskConfig<'warmLandingPages'> = {
  slug: WARM_LANDING_PAGES_TASK,
  retries: 0,
  schedule: [
    // After the nightly cache warm-up (midnight), outside visitor peaks.
    { cron: '30 3 * * *', queue: 'landingPages' },
  ],
  inputSchema: [
    { name: 'tenantId', type: 'text' },
    // After Apply changes: count only new pages, reusing cached searches.
    { name: 'cached', type: 'checkbox' },
  ],
  outputSchema: [
    { name: 'tenants', type: 'number', required: true },
    { name: 'pages', type: 'number', required: true },
    { name: 'warmed', type: 'number', required: true },
    { name: 'zeroResults', type: 'number', required: true },
    { name: 'failed', type: 'number', required: true },
  ],
  handler: async ({ input }) => ({
    output: await run(input?.tenantId, Boolean(input?.cached)),
  }),
};
