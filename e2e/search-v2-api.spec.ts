import { expect, test } from '@playwright/test';

import {
  v2ApiBaseUrlOf,
  v2ApiSitesOn,
  v2EnabledTenantsWithoutApiSite,
} from './fixtures/tenants';
import { BREAKS } from './v2-api/break-proxy';
import { knownFailure, unstableKnownFailure, V2_CHECKS } from './v2-api/checks';
import { KNOWN_FAILURES } from './v2-api/known-failures';

const tenantKey = process.env.E2E_TENANT_KEY?.toUpperCase();
const sites =
  process.env.E2E_TENANT_ENV?.toLowerCase() === 'prod'
    ? []
    : v2ApiSitesOn('dev').filter(
        (site) => !tenantKey || site.key === tenantKey,
      );

test('every site with v2 on has v2 API checks', () => {
  expect(v2EnabledTenantsWithoutApiSite('dev')).toEqual([]);
});

test('every v2 check has a break', () => {
  const broken = new Set(BREAKS.map((b) => b.check));
  const unproven = V2_CHECKS.map((c) => c.name).filter((n) => !broken.has(n));
  expect(unproven, 'checks without a break').toEqual([]);
});

for (const site of sites) {
  test.describe(`v2 search API ${site.key} dev`, () => {
    test.describe.configure({ mode: 'default' });

    for (const check of V2_CHECKS) {
      for (const place of check.places?.(site) ?? [undefined]) {
        const suffix = place ? ` [${place.label}]` : '';
        const title = `${site.key}: ${check.name}${suffix}`;
        // Fails 2026-12-24 (Norse ac7337924, Norse-API bc6fc22d): "98402" alone returns nothing; "food 400 Broad St Seattle WA" has 4 of 5 results in that place; "Phone & Internet" shows results with no question first (all three also on development). "Thurston County Food Bank" has other organizations in the top 5 (not compared with development).
        test(title, async () => {
          const known = KNOWN_FAILURES[title];
          test.fail(known !== undefined && !known.unstable, known?.reason);
          const baseUrl = v2ApiBaseUrlOf(site.key);
          const run = check.run(baseUrl, site, place);
          if (!known) return run;
          const judge = known.unstable ? unstableKnownFailure : knownFailure;
          return judge(baseUrl, known.assertion, run);
        });
      }
    }
  });
}
