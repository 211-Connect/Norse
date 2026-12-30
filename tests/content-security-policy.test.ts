import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { NextRequest } from 'next/server';

import { proxy } from '../src/proxy';

const ENFORCED = 'content-security-policy';
const REPORT_ONLY = 'content-security-policy-report-only';

describe('the security policy the proxy sends', () => {
  const LIMITER_KEY = Symbol.for('norse.loadShed.minuteLimiter');
  const store = globalThis as typeof globalThis & Record<symbol, unknown>;
  const realFetch = globalThis.fetch;
  let savedLimiter: unknown;

  before(() => {
    savedLimiter = store[LIMITER_KEY];
    store[LIMITER_KEY] = async () => true;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const host = new URL(String(input)).searchParams.get('host');
      return Response.json({
        tenantId: `tenant-${host}`,
        name: host,
        enabledLocales: ['en'],
        defaultLocale: 'en',
        auth: {
          requiresLogin: false,
          allowedEmailDomains: [],
          publicPages: [],
        },
        seo: { noindex: false },
        tags:
          host === 'tagged.example'
            ? {
                gtmContainerId: 'GTM-TEST',
                matomoContainerUrl: 'https://stats.example/js/container.js',
              }
            : { gtmContainerId: null, matomoContainerUrl: null },
      });
    }) as typeof fetch;
  });

  after(() => {
    store[LIMITER_KEY] = savedLimiter;
    globalThis.fetch = realFetch;
  });

  const visit = (host: string) =>
    proxy(
      new NextRequest(`https://${host}/`, { headers: { host } }),
    ) as Promise<Response>;

  const directive = (policy: string, name: string) =>
    policy
      .split(';')
      .map((part) => part.trim().split(/\s+/))
      .find(([key]) => key === name)
      ?.slice(1) ?? [];

  test('any tenant host gets the policy as report-only, with a nonce', async () => {
    const { headers } = await visit('plain.example');
    const policy = headers.get(REPORT_ONLY) ?? '';
    const nonce = headers.get('x-nonce');

    assert.equal(headers.get(ENFORCED), null);
    assert.ok(nonce);
    assert.ok(directive(policy, 'script-src').includes(`'nonce-${nonce}'`));
    assert.ok(!directive(policy, 'frame-src').some((s) => /google/.test(s)));
    assert.ok(!policy.includes('stats.example'));
  });

  for (const host of ['localhost', 'therc.vdh.virginia.gov']) {
    test(`${host} keeps the enforced policy`, async () => {
      const { headers } = await visit(host);

      assert.match(headers.get(ENFORCED) ?? '', /default-src 'self'/);
      assert.equal(headers.get(REPORT_ONLY), null);
    });
  }

  test("a tenant's tag settings add their sources", async () => {
    const policy =
      (await visit('tagged.example')).headers.get(REPORT_ONLY) ?? '';

    assert.ok(
      directive(policy, 'frame-src').includes(
        'https://www.googletagmanager.com',
      ),
    );
    for (const name of ['script-src', 'connect-src', 'img-src']) {
      assert.ok(
        directive(policy, name).includes('https://stats.example'),
        name,
      );
    }
  });
});
