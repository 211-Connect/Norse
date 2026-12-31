import assert from 'node:assert/strict';
import { after, before, describe, mock, test } from 'node:test';

import { NextRequest } from 'next/server';

import { proxy } from '../src/proxy';

const LIMITER_KEY = Symbol.for('norse.loadShed.minuteLimiter');
const ONE_DAY = 24 * 60 * 60 * 1000;

describe('login wall for a tenant with no locales configured', () => {
  const store = globalThis as typeof globalThis & Record<symbol, unknown>;
  const realFetch = globalThis.fetch;
  let savedLimiter: unknown;
  let cmsDown = false;

  before(() => {
    savedLimiter = store[LIMITER_KEY];
    store[LIMITER_KEY] = async () => true;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      if (String(input).includes('auth/session')) return Response.json({});
      if (cmsDown) return new Response('down', { status: 503 });
      return Response.json({
        tenantId: 'tenant-wall-test',
        name: 'Test',
        enabledLocales: [],
        defaultLocale: 'en',
        auth: {
          requiresLogin: true,
          allowedEmailDomains: [],
          publicPages: [],
        },
        seo: { noindex: false },
      });
    }) as typeof fetch;
    mock.timers.enable({ apis: ['Date'], now: Date.now() });
  });

  after(() => {
    mock.timers.reset();
    globalThis.fetch = realFetch;
    store[LIMITER_KEY] = savedLimiter;
  });

  const assertWalled = async (message: string) => {
    const response = await proxy(
      new NextRequest('https://wall.example/search'),
    );
    const location = response.headers.get('location');
    assert.ok(location?.includes('/auth/signin'), message);
  };

  test('the first request, a cached one and a stale one are all walled', async () => {
    await assertWalled('fresh lookup');
    await assertWalled('cached config');
    cmsDown = true;
    mock.timers.tick(ONE_DAY);
    await assertWalled('stale config after a failed lookup');
    await assertWalled('stale config from the cache');
  });
});
