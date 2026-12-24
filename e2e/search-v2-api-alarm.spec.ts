import { expect, test } from '@playwright/test';

import { v2ApiBaseUrlOf, v2ApiSitesOn } from './fixtures/tenants';
import {
  BREAKS,
  OUTAGE,
  startBreakProxy,
  ZIP_ONLY_EMPTY,
} from './v2-api/break-proxy';
import { knownFailure, V2_CHECKS } from './v2-api/checks';

const site = v2ApiSitesOn('dev')[0];
let proxy: Awaited<ReturnType<typeof startBreakProxy>>;

const checkNamed = (name: string) => {
  const check = V2_CHECKS.find((c) => c.name === name);
  if (!check) throw new Error(`No v2 check named ${name}`);
  return check;
};

test.describe('v2 search API alarm', () => {
  test.beforeAll(async () => {
    proxy = await startBreakProxy(v2ApiBaseUrlOf(site.key));
  });
  test.afterAll(async () => {
    await proxy.close();
  });

  for (const broken of BREAKS) {
    const title = `${site.key}: ${broken.name} fails ${broken.check}`;
    test(title, async () => {
      const check = checkNamed(broken.check);
      proxy.state.active = null;
      proxy.state.given = broken.given ?? null;
      const place = check.places?.(site).find((p) => p.label === broken.place);
      expect(Boolean(place), 'the place of the break is one of the check').toBe(
        Boolean(broken.place),
      );
      await check.run(proxy.url, site, place);
      proxy.state.active = broken;
      const failure: unknown = await check.run(proxy.url, site, place).then(
        () => null,
        (error) => error,
      );
      expect(failure, 'the broken check failed').toBeInstanceOf(Error);
      expect((failure as Error).message.split('\n')[0]).toContain(
        broken.assertion,
      );
    });
  }

  const knownZipFailure = async (broken: typeof OUTAGE) => {
    proxy.state.active = broken;
    proxy.state.given = null;
    return knownFailure(
      proxy.url,
      broken.assertion,
      checkNamed(broken.check).run(proxy.url, site),
    ).then(
      () => 'passed',
      () => 'known failure',
    );
  };

  test('an empty ZIP search is a known failure while the API answers', async () => {
    expect(await knownZipFailure(ZIP_ONLY_EMPTY)).toBe('known failure');
  });

  test('an outage is not taken for a known failure', async () => {
    expect(await knownZipFailure(OUTAGE)).toBe('passed');
  });
});
