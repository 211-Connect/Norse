import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  acceptedLookup,
  retryLookup,
} from '../src/app/(app)/shared/lib/refused-lookup';
import {
  createEndpointCheck,
  type EndpointTenant,
} from '../src/lib/public-endpoint/check';
import { errorAlertEmbed } from '../src/lib/public-endpoint/error-alert';
import { acceptedIds, MAX_RESOURCE_IDS } from '../src/lib/public-endpoint/ids';
import { createEndpointLimiter } from '../src/lib/public-endpoint/limits';
import {
  isTenantUrl,
  shareTarget,
  tenantHosts,
} from '../src/lib/public-endpoint/share-links';
import {
  shareSmsText,
  toUsCaPhone,
} from '../src/lib/public-endpoint/share-sms';
import {
  retryIfLimited,
  withUncachedLimit,
} from '../src/lib/public-endpoint/uncached';

const OPEN: EndpointTenant = { id: 't1' };
const WALLED: EndpointTenant = {
  id: 't1',
  auth: { requiresLogin: true, publicPages: ['home'] },
};

function guardOf(
  tenant: EndpointTenant | null,
  { signedIn = false, within = true } = {},
) {
  const calls: string[] = [];
  const check = createEndpointCheck({
    getTenant: async () => tenant,
    hasSession: async () => {
      calls.push('session');
      return signedIn;
    },
    withinLimit: async () => {
      calls.push('limit');
      return within;
    },
  });
  const isBotDenied = async () => {
    calls.push('arcjet');
    return false;
  };
  return { check, calls, isBotDenied };
}

describe('endpoint check', () => {
  test('refuses an unknown host and another tenant before anything else', async () => {
    for (const [tenant, clientTenantId] of [
      [null, 't1'],
      [OPEN, 't2'],
      [OPEN, ''],
      [OPEN, null],
      [OPEN, { $ne: null }],
    ] as const) {
      const { check, calls, isBotDenied } = guardOf(tenant);
      assert.deepEqual(
        await check({
          access: ['home'],
          clientTenantId,
          limit: 'resources',
          isBotDenied,
        }),
        { ok: false, reason: 'tenant' },
      );
      assert.deepEqual(calls, []);
    }
  });

  test('accepts the own tenant and never asks an open site for a session', async () => {
    const { check, calls, isBotDenied } = guardOf(OPEN);
    const result = await check({
      access: ['search-results'],
      clientTenantId: 't1',
      limit: 'resources',
      isBotDenied,
    });
    assert.equal(result.ok, true);
    assert.deepEqual(calls, ['limit', 'arcjet']);
  });

  test('login wall: public page, private page, signed in', async () => {
    const run = (access: never, signedIn: boolean) =>
      guardOf(WALLED, { signedIn }).check({ access });
    assert.equal((await run(['home'] as never, false)).ok, true);
    assert.equal((await run('any-public-page' as never, false)).ok, true);
    assert.deepEqual(await run(['search-results'] as never, false), {
      ok: false,
      reason: 'login',
    });
    assert.equal((await run(['search-results'] as never, true)).ok, true);

    const closed = { id: 't1', auth: { requiresLogin: true } };
    assert.equal(
      (await guardOf(closed).check({ access: 'any-public-page' })).ok,
      false,
    );
    assert.equal(
      (await guardOf(closed).check({ access: 'everyone' })).ok,
      true,
    );
  });

  test('a limited request never reaches Arcjet; a denied one is refused', async () => {
    const limited = guardOf(OPEN, { within: false });
    assert.deepEqual(
      await limited.check({
        access: ['home'],
        limit: 'ai',
        isBotDenied: limited.isBotDenied,
      }),
      { ok: false, reason: 'limit' },
    );
    assert.deepEqual(limited.calls, ['limit']);
    assert.deepEqual(
      await guardOf(OPEN).check({
        access: ['home'],
        isBotDenied: async () => true,
      }),
      { ok: false, reason: 'bot' },
    );
  });
});

describe('endpoint limiter', () => {
  const LIMIT = { windowSeconds: 60, visitor: 2, ip: 3, tenant: 100 };

  function redis() {
    const counts = new Map<string, number>();
    return {
      counts,
      increment: async (key: string) => {
        counts.set(key, (counts.get(key) ?? 0) + 1);
        return counts.get(key)!;
      },
    };
  }

  test('a dropped cookie does not lift the IP limit', async () => {
    const within = createEndpointLimiter({ ...redis(), now: () => 0 });
    const results: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      results.push(
        await within('x', LIMIT, { visitor: `v${i}`, ip: '1.1.1.1' }),
      );
    }
    assert.deepEqual(results, [true, true, true, false]);
  });

  test('refused requests do not use up the tenant quota', async () => {
    const { counts, increment } = redis();
    const within = createEndpointLimiter({ increment, now: () => 0 });
    for (let i = 0; i < 10; i++) {
      await within('x', LIMIT, { visitor: 'v', ip: '1.1.1.1', tenant: 't' });
    }
    const tenantKey = [...counts.keys()].find((k) => k.includes(':tenant:'))!;
    assert.equal(counts.get(tenantKey), 2);
  });

  test('keys hold no address, session or phone number', async () => {
    const { counts, increment } = redis();
    await createEndpointLimiter({ increment })(
      'sms',
      { windowSeconds: 60, visitor: 1, ip: 1, recipient: 1 },
      { visitor: 'session-1', ip: '203.0.113.9', recipient: '+12065550100' },
    );
    assert.equal(counts.size, 3);
    assert.doesNotMatch([...counts.keys()].join(), /session-1|203\.0|555/);
  });

  test('without Redis it still limits, and the window ends', async () => {
    let time = 0;
    for (const increment of [
      async () => null,
      async () => Promise.reject(new Error('down')),
    ]) {
      time = 0;
      const within = createEndpointLimiter({ increment, now: () => time });
      const ask = () => within('x', LIMIT, { visitor: 'v' });
      assert.deepEqual(
        [await ask(), await ask(), await ask()],
        [true, true, false],
      );
      time = 61_000;
      assert.equal(await ask(), true);
    }
  });

  test('0 turns one limit off', async () => {
    const within = createEndpointLimiter({ increment: async () => 1e6 });
    assert.equal(
      await within('x', { windowSeconds: 60, ip: 0 }, { ip: 'a' }),
      true,
    );
  });
});

describe('limit on uncached lookups only', () => {
  test('a cached answer is not counted, a refused one is the fallback', async () => {
    let asked = 0;
    const no = async () => {
      asked++;
      return false;
    };
    assert.equal(
      await withUncachedLimit(no, async () => 'cached', 'none'),
      'cached',
    );
    assert.equal(asked, 0);
    let fetched = false;
    const result = await withUncachedLimit(
      no,
      async (beforeFetch) => {
        await beforeFetch();
        fetched = true;
        return 'fetched';
      },
      'none',
    );
    assert.equal(result, 'none');
    assert.equal(fetched, false);
  });

  test('other errors pass; the server retries when it joined a refused lookup', async () => {
    await assert.rejects(
      withUncachedLimit(
        async () => true,
        async () => Promise.reject(new Error('upstream')),
        'none',
      ),
      /upstream/,
    );
    let refusal: unknown;
    await withUncachedLimit(
      async () => false,
      (beforeFetch) =>
        beforeFetch().then(
          () => 'x',
          (error) => {
            refusal = error;
            throw error;
          },
        ),
      'none',
    );
    let calls = 0;
    assert.equal(
      await retryIfLimited(async () => {
        if (++calls === 1) throw refusal;
        return 'own fetch';
      }),
      'own fetch',
    );
  });
});

describe('ids', () => {
  test('caps, dedupes and rejects anything but strings', () => {
    assert.deepEqual(acceptedIds(['a', 'a', '', 'b'], 10), ['a', 'b']);
    const many = (n: number) => Array.from({ length: n }, (_, i) => `id${i}`);
    assert.equal(
      acceptedIds(many(MAX_RESOURCE_IDS), MAX_RESOURCE_IDS)?.length,
      100,
    );
    assert.equal(
      acceptedIds(many(MAX_RESOURCE_IDS + 1), MAX_RESOURCE_IDS),
      null,
    );
    for (const bad of [
      null,
      'a',
      { length: 1 },
      [1],
      [{}],
      ['x'.repeat(201)],
    ]) {
      assert.equal(acceptedIds(bad, 10), null);
    }
  });
});

const HOSTS = tenantHosts(
  { trustedDomains: [{ domain: 'www.help.org' }, { domain: 'help.org' }] },
  ['localhost:3000', null, undefined],
);

describe('share links', () => {
  test('only http(s) links to the own hosts', () => {
    for (const ok of [
      'https://help.org/en/search?query=food',
      'http://localhost:3000/en',
      'https://HELP.org:8443/x',
    ]) {
      assert.equal(isTenantUrl(ok, HOSTS), true, ok);
    }
    for (const bad of [
      'https://evil.com/help.org',
      'https://help.org.evil.com/',
      'https://help.org@evil.com/',
      'https://user:pw@help.org/',
      'javascript:alert(1)//help.org',
      'ftp://help.org/',
      '//help.org/',
      '/en/search',
      '',
      null,
      {},
    ]) {
      assert.equal(isTenantUrl(bad, HOSTS), false, String(bad));
    }
  });

  test('a stored link never leaves the site', () => {
    const go = (url: string) => shareTarget(url, HOSTS, 'https://help.org');
    assert.equal(
      go('https://help.org/en/search?a=1#x'),
      'https://help.org/en/search?a=1#x',
    );
    assert.equal(
      go('https://old-name.org/en/search?a=1'),
      'https://help.org/en/search?a=1',
    );
    assert.equal(
      go('https://evil.com//evil.com/x'),
      'https://help.org/evil.com/x',
    );
    assert.equal(
      go('https://evil.com/\\evil.com'),
      'https://help.org/evil.com',
    );
    assert.equal(go('javascript:alert(1)'), null);
    assert.equal(go('not a url'), null);
  });
});

describe('texts', () => {
  test('US and Canadian numbers only', () => {
    for (const ok of [
      '(206) 555-0100',
      '206-555-0100',
      '+1 206 555 0100',
      '12065550100',
      '206.555.0100',
    ]) {
      assert.equal(toUsCaPhone(ok), '+12065550100', ok);
    }
    assert.equal(toUsCaPhone('416 555 0100'), '+14165550100');
    for (const bad of [
      '+44 20 7946 0958',
      '+1 876 555 0100',
      '900 555 0100',
      '911',
      '106 555 0100',
      '2065550100x5',
      '',
      null,
      2065550100,
    ]) {
      assert.equal(toUsCaPhone(bad), null, String(bad));
    }
  });

  test('keeps a normal title and link', () => {
    assert.equal(
      shareSmsText('Food Bank\n\nhttps://help.org/share/ab12', HOSTS),
      'Food Bank\n\nhttps://help.org/share/ab12',
    );
    assert.equal(
      shareSmsText('Comida 24/7: niños & más\n\nhttps://help.org/x', HOSTS),
      'Comida 24/7: niños & más\n\nhttps://help.org/x',
    );
    assert.equal(
      shareSmsText('https://help.org/x', HOSTS),
      'https://help.org/x',
    );
  });

  test('drops a title that carries a link or a number, cuts a long one', () => {
    for (const title of [
      'Pay at evil.com now',
      'https://evil.com',
      'www.evil',
      'Call 206-555-0100',
      'Call (206) 555 0100 today',
    ]) {
      assert.equal(
        shareSmsText(`${title}\n\nhttps://help.org/x`, HOSTS),
        'https://help.org/x',
        title,
      );
    }
    const long = shareSmsText(
      `${'a'.repeat(500)}\n\nhttps://help.org/x`,
      HOSTS,
    )!;
    assert.equal(long.split('\n')[0].length, 160);
  });

  test('refuses a text without a link to the own site', () => {
    for (const bad of [
      'You won a prize',
      'Hi\n\nhttps://evil.com/x',
      'https://help.org/x\n\nhttps://evil.com/x',
      'Hi\n\nhttps://help.org/x and more',
      '',
      null,
      'a'.repeat(5_000),
    ]) {
      assert.equal(shareSmsText(bad, HOSTS), null, String(bad).slice(0, 40));
    }
  });
});

test('error alert: plain text, own links only, no query', () => {
  const embed = errorAlertEmbed({
    message: '``` @everyone [x](https://evil.com)',
    url: 'https://help.org/en/search?query=private#x',
    brandName: undefined,
    faviconUrl: '/favicon.ico',
    hostname: 'help.org',
    hosts: HOSTS,
  });
  assert.equal(embed.url, 'https://help.org/en/search');
  assert.equal(embed.author.icon_url, undefined);
  assert.match(embed.description, /^```\n''' @everyone .*\n```$/);
  assert.equal(
    errorAlertEmbed({
      message: 'x'.repeat(9_000),
      url: 'https://evil.com',
      brandName: 'B',
      faviconUrl: null,
      hostname: '',
      hosts: HOSTS,
    }).url,
    undefined,
  );
});

describe('refused lookups in the browser', () => {
  test('a refusal is an error, an empty answer is not', () => {
    assert.throws(() => acceptedLookup(null), { name: 'RefusedLookupError' });
    assert.deepEqual(acceptedLookup([]), []);
  });

  test('a refusal is never retried; other failures are, three times', () => {
    let refusal: Error | undefined;
    try {
      acceptedLookup(null);
    } catch (error) {
      refusal = error as Error;
    }
    assert.equal(retryLookup(0, refusal!), false);
    assert.equal(retryLookup(2, new Error('network')), true);
    assert.equal(retryLookup(3, new Error('network')), false);
  });
});
