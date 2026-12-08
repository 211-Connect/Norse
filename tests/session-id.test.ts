// The `session-id` cookie (docs/session-id.md): on a first visit the proxy mints one ID and puts it both on the
// response (Set-Cookie, SameSite=Lax) and into the request it forwards to the render, so the first render and
// the `x-session-id` header to Norse-API use the same ID as the cookie.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { i18nRouter } from 'next-i18n-router';
import { NextRequest } from 'next/server';

import {
  ensureSessionId,
  setSessionIdCookie,
} from '../src/middlewares/sessionIdMiddleware';
import { proxy } from '../src/proxy';

const ORIGIN = 'https://tenant.example';
const SESSION_ID = 'session-id';

/** The `session-id` value in a `cookie` header (what the render's `cookies()` reads). */
function cookieHeaderValue(header: string | null): string | undefined {
  return header
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_ID}=`))
    ?.slice(SESSION_ID.length + 1);
}

/** The cookie the request is forwarded with (`NextResponse.next({ request: { headers } })`). */
const forwardedSessionId = (response: Response) =>
  cookieHeaderValue(response.headers.get('x-middleware-request-cookie'));

const sessionSetCookies = (response: Response) =>
  response.headers
    .getSetCookie()
    .filter((cookie) => cookie.startsWith(`${SESSION_ID}=`));

const setCookieValue = (setCookie: string) =>
  setCookie.split(';')[0].slice(SESSION_ID.length + 1);

const request = (path: string, cookie?: string) =>
  new NextRequest(new URL(path, ORIGIN), {
    headers: cookie ? { cookie } : {},
  });

const i18nConfig = { defaultLocale: 'en', locales: ['en', 'es'] };

describe('sessionIdMiddleware with i18nRouter', () => {
  test('a new visitor gets one ID in the response cookie and in the forwarded request', () => {
    const req = request('/resource/abc', 'NEXT_LOCALE=en');
    const { sessionId, minted } = ensureSessionId(req);
    assert.equal(minted, true);
    assert.match(sessionId, /^[0-9a-f]{32}$/);

    const response = i18nRouter(req, i18nConfig);
    setSessionIdCookie(response, sessionId);

    assert.equal(forwardedSessionId(response), sessionId);
    assert.match(
      response.headers.get('x-middleware-request-cookie') ?? '',
      /NEXT_LOCALE=en/,
      'the client cookies are still forwarded',
    );
    const [setCookie, ...rest] = sessionSetCookies(response);
    assert.deepEqual(rest, []);
    assert.equal(setCookieValue(setCookie), sessionId);
  });

  test('the cookie is SameSite=Lax, HttpOnly, Path=/ and has no lifetime', () => {
    const req = request('/');
    const { sessionId } = ensureSessionId(req);
    const response = i18nRouter(req, i18nConfig);
    setSessionIdCookie(response, sessionId);
    const [setCookie] = sessionSetCookies(response);
    const attrs = setCookie.toLowerCase();
    assert.match(attrs, /samesite=lax/);
    assert.match(attrs, /httponly/);
    assert.match(attrs, /path=\//);
    assert.doesNotMatch(attrs, /max-age|expires/);
  });

  test('an existing cookie is kept and not set again', () => {
    const req = request('/resource/abc', `${SESSION_ID}=existing123`);
    const { sessionId, minted } = ensureSessionId(req);
    assert.equal(minted, false);
    assert.equal(sessionId, 'existing123');
    assert.equal(req.cookies.get(SESSION_ID)?.value, 'existing123');
  });

  test('an empty cookie counts as none', () => {
    const req = request('/resource/abc', `${SESSION_ID}=`);
    const { sessionId, minted } = ensureSessionId(req);
    assert.equal(minted, true);
    assert.equal(req.cookies.get(SESSION_ID)?.value, sessionId);
  });
});

describe('proxy', () => {
  const LIMITER_KEY = Symbol.for('norse.loadShed.minuteLimiter');
  const store = globalThis as typeof globalThis & Record<symbol, unknown>;
  const realFetch = globalThis.fetch;
  let savedLimiter: unknown;

  before(() => {
    // No Redis in unit tests: let every request through the minute limit.
    savedLimiter = store[LIMITER_KEY];
    store[LIMITER_KEY] = async () => true;
    globalThis.fetch = (async () =>
      Response.json({
        tenantId: 'tenant-session-test',
        name: 'Test',
        enabledLocales: ['en', 'es'],
        defaultLocale: 'en',
        auth: {
          requiresLogin: false,
          allowedEmailDomains: [],
          publicPages: [],
        },
        seo: { noindex: false },
      })) as typeof fetch;
  });

  after(() => {
    globalThis.fetch = realFetch;
    store[LIMITER_KEY] = savedLimiter;
  });

  test('first visit straight to a resource page: render, Set-Cookie and returning flag agree', async () => {
    const response = await proxy(request('/resource/abc'));
    const [setCookie, ...rest] = sessionSetCookies(response);
    assert.deepEqual(rest, []);
    const sessionId = setCookieValue(setCookie);
    assert.match(sessionId, /^[0-9a-f]{32}$/);
    assert.match(setCookie.toLowerCase(), /samesite=lax/);
    assert.equal(forwardedSessionId(response), sessionId);
    assert.equal(
      response.headers.get('x-middleware-request-x-norse-client-returning'),
      '0',
      'still a new client, although the request now carries the cookie',
    );
  });

  test('a returning visitor keeps the ID and gets no new cookie', async () => {
    const response = await proxy(
      request('/resource/abc', `${SESSION_ID}=existing123`),
    );
    assert.deepEqual(sessionSetCookies(response), []);
    assert.equal(forwardedSessionId(response), 'existing123');
    assert.equal(
      response.headers.get('x-middleware-request-x-norse-client-returning'),
      '1',
    );
  });

  test('a locale redirect carries the one new ID', async () => {
    const response = await proxy(request('/en/resource/abc'));
    assert.ok(response.status >= 300 && response.status < 400);
    const setCookies = sessionSetCookies(response);
    assert.equal(setCookies.length, 1);
    assert.match(setCookieValue(setCookies[0]), /^[0-9a-f]{32}$/);
  });
});
