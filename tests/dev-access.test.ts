import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  isDevSiteVisitor,
  mayOpenDevSite,
  normalizeEmail,
} from '../src/lib/dev-access/allowed';
import { tenantAdminOfThisSiteFieldAccess } from '../src/payload/collections/Tenants/access/tenantAdminField';
import {
  type CodeStore,
  checkDevAccessCode,
  createDevAccessCode,
  storeDevAccessCode,
} from '../src/lib/dev-access/code';
import {
  DEV_ACCESS_CODE_MAX_ATTEMPTS,
  assertDevAccessCodesCanBeEmailed,
} from '../src/lib/dev-access/config';
import { isDevAccessPath, safeRedirectPath } from '../src/lib/dev-access/gate';
import {
  readDevAccessGrant,
  signDevAccessGrant,
} from '../src/lib/dev-access/grant';

const SECRET = 's'.repeat(40);
const HOST = 'dev-wa211.c211.io';
const NOW = 1_800_000_000_000;

function memoryStore(): CodeStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    async set(key, value) {
      data.set(key, value);
    },
    async get(key) {
      return data.get(key) ?? null;
    },
    async del(key) {
      data.delete(key);
    },
    async incrementWithTtl(key) {
      const next = Number(data.get(key) ?? 0) + 1;
      data.set(key, String(next));
      return next;
    },
  };
}

describe('dev access grant', () => {
  const grant = { email: 'a@b.org', host: HOST, expiresAt: NOW / 1000 + 60 };

  test('reads back what it signed, for its host until it expires', () => {
    const value = signDevAccessGrant(grant, SECRET);
    assert.deepEqual(readDevAccessGrant(value, HOST, SECRET, NOW), grant);
    assert.equal(
      readDevAccessGrant(value, 'dev-va211.c211.io', SECRET, NOW),
      null,
    );
    assert.equal(readDevAccessGrant(value, HOST, SECRET, NOW + 61_000), null);
  });

  test('refuses another secret, a changed payload and junk', () => {
    const value = signDevAccessGrant(grant, SECRET);
    assert.equal(readDevAccessGrant(value, HOST, 'x'.repeat(40), NOW), null);

    const [, signature] = value.split('.');
    const forged = Buffer.from(
      JSON.stringify({ e: 'evil@b.org', h: HOST, x: grant.expiresAt }),
    ).toString('base64url');
    assert.equal(
      readDevAccessGrant(`${forged}.${signature}`, HOST, SECRET, NOW),
      null,
    );

    for (const junk of [undefined, '', 'abc', 'a.b', `${value}.x`]) {
      assert.equal(readDevAccessGrant(junk, HOST, SECRET, NOW), null);
    }
  });
});

describe('dev access codes', () => {
  test('are six digits', () => {
    for (let i = 0; i < 50; i += 1) {
      assert.match(createDevAccessCode(), /^\d{6}$/);
    }
  });

  test('work once, for their host and address only', async () => {
    const store = memoryStore();
    const args = {
      host: HOST,
      email: 'a@b.org',
      code: '123456',
      secret: SECRET,
    };
    await storeDevAccessCode(args, store);
    assert.ok(
      ![...store.data.values()].includes('123456'),
      'only a hash is kept',
    );

    assert.equal(
      await checkDevAccessCode({ ...args, host: 'other.c211.io' }, store),
      'invalid',
    );
    assert.equal(
      await checkDevAccessCode({ ...args, email: 'c@b.org' }, store),
      'invalid',
    );
    assert.equal(await checkDevAccessCode(args, store), 'ok');
    assert.equal(await checkDevAccessCode(args, store), 'invalid');
  });

  test('stop after too many wrong guesses, and a new code does not reset them', async () => {
    const store = memoryStore();
    const args = {
      host: HOST,
      email: 'a@b.org',
      code: '123456',
      secret: SECRET,
    };
    await storeDevAccessCode(args, store);
    for (let i = 0; i < DEV_ACCESS_CODE_MAX_ATTEMPTS; i += 1) {
      assert.equal(
        await checkDevAccessCode({ ...args, code: '000000' }, store),
        'invalid',
      );
    }
    assert.equal(await checkDevAccessCode(args, store), 'too_many_attempts');

    // Asking again must not buy more guesses: the count runs out on its own.
    await storeDevAccessCode({ ...args, code: '654321' }, store);
    assert.equal(
      await checkDevAccessCode({ ...args, code: '654321' }, store),
      'too_many_attempts',
    );

    for (const key of store.data.keys()) {
      if (key.endsWith(':attempts')) store.data.delete(key); // the TTL ran out
    }
    assert.equal(
      await checkDevAccessCode({ ...args, code: '654321' }, store),
      'ok',
    );
  });
});

describe('dev access paths', () => {
  test('the gate page, with or without a locale', () => {
    assert.equal(isDevAccessPath('/dev-access'), true);
    assert.equal(isDevAccessPath('/dev-access/'), true);
    assert.equal(isDevAccessPath('/es/dev-access'), true);
    assert.equal(isDevAccessPath('/search/dev-access'), false);
    assert.equal(isDevAccessPath('/'), false);
    assert.equal(isDevAccessPath('/dev-access/x'), false);
  });

  test('redirects stay on the site and off the gate', () => {
    assert.equal(safeRedirectPath('/search?query=food'), '/search?query=food');
    assert.equal(safeRedirectPath(undefined), '/');
    assert.equal(safeRedirectPath('https://evil.example'), '/');
    assert.equal(safeRedirectPath('//evil.example'), '/');
    assert.equal(safeRedirectPath('/\\evil.example'), '/');
    assert.equal(safeRedirectPath('/dev-access?redirect=/x'), '/');
  });
});

describe('emailing codes', () => {
  test('a deployed server without SendGrid refuses rather than log codes', () => {
    assert.throws(
      () => assertDevAccessCodesCanBeEmailed({ NODE_ENV: 'production' }),
      /SENDGRID_API_KEY/,
    );
    assert.doesNotThrow(() =>
      assertDevAccessCodesCanBeEmailed({
        NODE_ENV: 'production',
        SENDGRID_API_KEY: 'SG.x',
      }),
    );
    assert.doesNotThrow(() =>
      assertDevAccessCodesCanBeEmailed({ NODE_ENV: 'development' }),
    );
  });
});

describe('who may open a dev site', () => {
  test('members of the tenant, super-admins and support', () => {
    const member = {
      roles: ['tenant' as const],
      tenants: [{ tenant: 'tenant-1', roles: ['tenant-editor' as const] }],
    };
    assert.equal(mayOpenDevSite(member, 'tenant-1'), true);
    assert.equal(mayOpenDevSite(member, 'tenant-2'), false);
    assert.equal(
      mayOpenDevSite({ roles: ['super-admin'], tenants: [] }, 'tenant-2'),
      true,
    );
    assert.equal(
      mayOpenDevSite({ roles: ['support'], tenants: [] }, 'tenant-2'),
      true,
    );
    assert.equal(
      mayOpenDevSite({ roles: ['tenant'], tenants: [] }, 'tenant-1'),
      false,
    );
  });

  test('email addresses are normalized', () => {
    assert.equal(normalizeEmail('  A@B.Org '), 'a@b.org');
    assert.equal(normalizeEmail('not an email'), null);
    assert.equal(normalizeEmail(42), null);
    assert.equal(normalizeEmail(`${'a'.repeat(250)}@b.org`), null);
  });
});

describe('dev site visitors', () => {
  const site = {
    devSiteAccess: {
      visitors: [{ email: ' Partner@Example.org ' }, { email: null }],
    },
  };

  test('a listed address may open the dev site, case and spaces aside', () => {
    assert.equal(isDevSiteVisitor(site, 'partner@example.org'), true);
    assert.equal(isDevSiteVisitor(site, 'other@example.org'), false);
  });

  test('no list, no visitors', () => {
    assert.equal(isDevSiteVisitor(null, 'partner@example.org'), false);
    assert.equal(isDevSiteVisitor({}, 'partner@example.org'), false);
    assert.equal(
      isDevSiteVisitor({ devSiteAccess: { visitors: null } }, 'a@b.org'),
      false,
    );
  });

  test("the list is for super-admins, support and the Site's tenant admins", () => {
    const access = (user: unknown, siteId = 'site-1') =>
      tenantAdminOfThisSiteFieldAccess({
        req: { user } as never,
        id: siteId,
        doc: { id: siteId } as never,
      } as never);
    const member = (role: string) => ({
      roles: ['tenant'],
      tenants: [{ tenant: 'site-1', roles: [role] }],
    });

    assert.equal(access(null), false);
    assert.equal(access({ roles: ['super-admin'], tenants: [] }), true);
    assert.equal(access({ roles: ['support'], tenants: [] }), true);
    assert.equal(access(member('tenant-admin')), true);
    assert.equal(access(member('tenant-admin'), 'site-2'), false);
    assert.equal(access(member('tenant-editor')), false);
  });
});
