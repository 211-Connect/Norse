import { expect, test } from '@playwright/test';

import { v2ApiBaseUrlOf, v2ApiSitesOn } from './fixtures/tenants';
import {
  BREAKS,
  OUTAGE,
  startBreakProxy,
  ZIP_ONLY_EMPTY,
} from './v2-api/break-proxy';
import { knownFailure, unstableKnownFailure, V2_CHECKS } from './v2-api/checks';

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
    // Fails 2026-12-24 (Norse ac7337924, Norse-API bc6fc22d): the cases for "98402" (also on development) and for the organization "Thurston County Food Bank" (not compared) fail for the reasons noted in search-v2-api.spec.ts.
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

  // Whoever reads a red run needs red to mean something new: a fault that
  // comes and goes stays green, and any other failure still shows.
  const unstableZipCheck = (
    broken: typeof OUTAGE | null,
    assertion = ZIP_ONLY_EMPTY.assertion,
  ) => {
    proxy.state.active = broken;
    proxy.state.given = null;
    return unstableKnownFailure(
      proxy.url,
      assertion,
      checkNamed(ZIP_ONLY_EMPTY.check).run(proxy.url, site),
    );
  };

  test('an unstable known failure is green when it passes', async () => {
    await unstableZipCheck(null);
  });

  test('an unstable known failure is green when it fails', async () => {
    await unstableZipCheck(ZIP_ONLY_EMPTY);
  });

  test('an unstable known failure is red on any other failure', async () => {
    await expect(unstableZipCheck(OUTAGE)).rejects.toThrow();
    await expect(
      unstableZipCheck(ZIP_ONLY_EMPTY, 'another fault'),
    ).rejects.toThrow();
  });
});
