import { test } from '@playwright/test';

import { TENANT_FIXTURES, V2_API_SITES } from './fixtures/tenants';
import { V2_CHECKS } from './v2-api/checks';
import { KNOWN_FAILURES } from './v2-api/known-failures';

const tenantKey = process.env.E2E_TENANT_KEY?.toUpperCase();
const sites =
  process.env.E2E_TENANT_ENV?.toLowerCase() === 'prod'
    ? []
    : V2_API_SITES.filter((site) => !tenantKey || site.key === tenantKey);

for (const site of sites) {
  test.describe(`v2 search API ${site.key} dev`, () => {
    test.describe.configure({ mode: 'default' });

    for (const check of V2_CHECKS) {
      for (const place of check.places?.(site) ?? [undefined]) {
        const suffix = place ? ` [${place.label}]` : '';
        const title = `${site.key}: ${check.name}${suffix}`;
        test(title, async () => {
          const known = KNOWN_FAILURES[title];
          test.fail(known !== undefined, known?.reason);
          const run = check.run(
            TENANT_FIXTURES[site.key].baseUrl.dev,
            site,
            place,
          );
          if (!known) return run;
          const error = await run.then(
            () => undefined,
            (thrown: Error) => thrown,
          );
          if (error?.message.includes(known.assertion)) throw error;
          if (error) console.error(`not the known failure: ${error.message}`);
        });
      }
    }
  });
}
