import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { busyHeaders, renderBusyPage } from '../src/lib/load-shed/busy-page';
import {
  LOAD_SHED_DEFAULT_MAX_CONCURRENT_PER_TENANT,
  LOAD_SHED_DEFAULT_MAX_PER_MINUTE_PER_TENANT,
  botRouteOf,
  isLandingPath,
  loadShedRouteOf,
  normalizedBasePath,
  parseLimit,
  readLoadShedLimits,
} from '../src/lib/load-shed/config';
import { botLaneOf } from '../src/lib/load-shed/bot-lane';
import {
  createLoadShedHandler,
  isRscRequest,
} from '../src/lib/load-shed/http-hook';
import {
  createConcurrencyLimiter,
  createMinuteLimiter,
} from '../src/lib/load-shed/limiters';
import {
  clearTenantRegistry,
  rememberTenant,
  tenantForHost,
} from '../src/lib/load-shed/tenant-registry';
import {
  type RequestRecord,
  requestOutcomeOf,
} from '../src/lib/telemetry/requests';

describe('load-shed config', () => {
  test('limits default to 20 concurrent and 600 a minute; 0 turns one off', () => {
    assert.deepEqual(readLoadShedLimits({}), {
      maxConcurrentPerTenant: LOAD_SHED_DEFAULT_MAX_CONCURRENT_PER_TENANT,
      maxPerMinutePerTenant: LOAD_SHED_DEFAULT_MAX_PER_MINUTE_PER_TENANT,
      landingMaxPerMinute: 120,
      botLanes: {
        search_engine: { maxConcurrent: 4, maxPerMinute: 300 },
        bot: { maxConcurrent: 4, maxPerMinute: 60 },
      },
    });
    assert.equal(LOAD_SHED_DEFAULT_MAX_CONCURRENT_PER_TENANT, 20);
    assert.equal(LOAD_SHED_DEFAULT_MAX_PER_MINUTE_PER_TENANT, 600);
    assert.deepEqual(
      readLoadShedLimits({
        LOAD_SHED_MAX_CONCURRENT_PER_TENANT: '0',
        LOAD_SHED_MAX_PER_MINUTE_PER_TENANT: '1200',
        LOAD_SHED_LANDING_MAX_PER_MINUTE: '0',
        LOAD_SHED_SEARCH_ENGINE_MAX_PER_MINUTE: '0',
        LOAD_SHED_BOT_MAX_CONCURRENT: '2',
      }),
      {
        maxConcurrentPerTenant: 0,
        maxPerMinutePerTenant: 1200,
        landingMaxPerMinute: 0,
        botLanes: {
          search_engine: { maxConcurrent: 4, maxPerMinute: 0 },
          bot: { maxConcurrent: 2, maxPerMinute: 60 },
        },
      },
    );
    assert.equal(parseLimit('-3', 7), 7);
    assert.equal(parseLimit('2.5', 7), 7);
    assert.equal(parseLimit('nope', 7), 7);
  });

  test('limits search, search detail and original detail pages, with or without a locale', () => {
    for (const path of [
      '/search',
      '/search/',
      '/en/search',
      '/es/search/abc-123',
      '/zh-Hans/search',
      '/details/original/xyz',
      '/so/details/original/xyz',
    ]) {
      assert.equal(loadShedRouteOf(path, ''), 'page', path);
    }
    assert.equal(loadShedRouteOf('/api/search-pins', ''), 'api');
    assert.equal(loadShedRouteOf('/api/v2-search', ''), 'api');
    assert.equal(loadShedRouteOf('/api/v2-search/', ''), 'api');
    for (const path of [
      '/',
      '/en',
      '/en/topics',
      '/en/search/a/b',
      '/details/original',
      '/api/search',
      '/_next/static/chunk.js',
      '/admin',
    ]) {
      assert.equal(loadShedRouteOf(path, ''), null, path);
    }
  });

  test('landing paths: hubs, landing pages and the HTML sitemap', () => {
    for (const path of [
      '/food-pantries',
      '/food-pantries/boone-county-ne',
      '/es/bancos-de-alimentos/omaha-ne',
      '/zh-Hans/food-pantries/',
      '/wic/omaha-ne',
      '/sitemap',
      '/es/sitemap/food-pantries',
    ]) {
      assert.equal(isLandingPath(path, ''), true, path);
    }
    for (const path of [
      '/',
      '/es',
      '/search',
      '/es/search/0a1b',
      '/details/original/1',
      '/legal/privacy',
      '/guides/food/omaha-ne',
      '/topics',
      '/sitemaps/landing-1.xml',
      '/robots.txt',
      '/api/health',
      '/food-pantries/omaha-ne/more',
    ]) {
      assert.equal(isLandingPath(path, ''), false, path);
    }
    assert.equal(
      isLandingPath('/adresources/food/omaha-ne/', '/adresources'),
      true,
    );
  });

  test('bots are limited on every page, never on assets, robots.txt or sitemaps', () => {
    for (const path of [
      '/',
      '/en',
      '/food-pantries',
      '/es/food-pantries/fairfax-county-va',
      '/guides/food/fairfax-county-va',
      '/sitemap',
      '/sitemap/food-pantries',
      '/search',
      '/details/original/a.b',
    ]) {
      assert.equal(botRouteOf(path, ''), 'page', path);
    }
    assert.equal(botRouteOf('/api/search-pins', ''), 'api');
    for (const path of [
      '/robots.txt',
      '/sitemap.xml',
      '/sitemaps/landing-1.xml',
      '/favicon.ico',
      '/_next/static/chunk.js',
      '/_next/image',
      '/api/health',
      '/admin',
      '/images/logo',
    ]) {
      assert.equal(botRouteOf(path, ''), null, path);
    }
    assert.equal(botRouteOf('/mboa/robots.txt', '/mboa'), null);
    assert.equal(botRouteOf('/mboa', '/mboa'), 'page');
  });

  test('search engines and link previews get the gentler lane', () => {
    for (const bot of [
      'GOOGLE_CRAWLER',
      'BING_CRAWLER',
      'META_EXTERNALHIT',
      'FACEBOOK_CRAWLER',
      'SLACK_CRAWLER',
    ]) {
      assert.equal(botLaneOf(bot), 'search_engine', bot);
    }
    for (const bot of ['META_CRAWLER', 'PERPLEXITY_CRAWLER', 'NOT_A_BOT']) {
      assert.equal(botLaneOf(bot), 'bot', bot);
    }
  });

  test('a hostile URL does not block the event loop', () => {
    const started = performance.now();
    for (const path of [
      `/${'.'.repeat(15_000)}/x`,
      '/a.b'.repeat(4_000) + '/x',
      `/${'a-'.repeat(7_500)}/x`,
    ]) {
      assert.equal(botRouteOf(path, ''), 'page');
    }
    assert.ok(performance.now() - started < 50);
  });

  test('strips the custom base path', () => {
    assert.equal(normalizedBasePath('/mboa/'), '/mboa');
    assert.equal(normalizedBasePath(undefined), '');
    assert.equal(loadShedRouteOf('/mboa/en/search', '/mboa'), 'page');
    assert.equal(loadShedRouteOf('/mboa/api/search-pins', '/mboa'), 'api');
    assert.equal(loadShedRouteOf('/mboa/api/v2-search', '/mboa'), 'api');
    assert.equal(loadShedRouteOf('/mboa', '/mboa'), null);
  });

  test('MBOA: base path /adresources and trailing slashes', () => {
    const basePath = normalizedBasePath('adresources');
    // The HTTP hook sees the raw URL, with the base path.
    for (const path of [
      '/adresources/search/',
      '/adresources/en/search/',
      '/adresources/search/abc-123/',
      '/adresources/details/original/xyz/',
    ]) {
      assert.equal(loadShedRouteOf(path, basePath), 'page', path);
    }
    // The proxy sees nextUrl.pathname, with the base path already stripped.
    assert.equal(loadShedRouteOf('/search/', basePath), 'page');
    assert.equal(loadShedRouteOf('/adresources/', basePath), null);
    assert.equal(loadShedRouteOf('/adresources/topics/', basePath), null);
  });
});

describe('concurrency limiter', () => {
  test('allows up to max per key, then refuses until a slot is released', () => {
    const limiter = createConcurrencyLimiter(2);
    const a1 = limiter.tryAcquire('a');
    const a2 = limiter.tryAcquire('a');
    assert.ok(a1 && a2);
    assert.equal(limiter.tryAcquire('a'), null);
    assert.ok(limiter.tryAcquire('b'), 'other tenants are unaffected');

    a1();
    a1(); // idempotent
    assert.equal(limiter.inFlight().get('a'), 1);
    assert.ok(limiter.tryAcquire('a'));
  });

  test('forgets a key once nothing is in flight', () => {
    const limiter = createConcurrencyLimiter(1);
    limiter.tryAcquire('a')?.();
    assert.equal(limiter.inFlight().has('a'), false);
  });
});

describe('minute limiter', () => {
  function setup(answer: (count: number) => Promise<number | null>) {
    const keys: string[] = [];
    const counts = new Map<string, number>();
    let clock = Date.parse('2026-11-17T12:00:10.000Z');
    const allow = createMinuteLimiter({
      max: 3,
      timeoutMs: 20,
      now: () => clock,
      increment: (key) => {
        keys.push(key);
        const count = (counts.get(key) ?? 0) + 1;
        counts.set(key, count);
        return answer(count);
      },
    });
    return {
      allow,
      keys,
      advance: (ms: number) => {
        clock += ms;
      },
    };
  }

  test('allows up to max a minute, then stops asking Redis for the rest of the minute', async () => {
    const { allow, keys, advance } = setup(async (count) => count);
    const results: boolean[] = [];
    for (let i = 0; i < 5; i += 1) results.push(await allow('tenant'));
    assert.deepEqual(results, [true, true, true, false, false]);
    assert.equal(keys.length, 4, 'the 5th request is refused locally');
    assert.match(keys[0], /^loadshed:tenant:\d+$/);

    advance(60_000);
    assert.equal(await allow('tenant'), true, 'a new minute asks again');
    assert.notEqual(keys.at(-1), keys[0]);
  });

  test('fails open when Redis is unavailable or slow', async () => {
    const down = setup(async () => null);
    assert.equal(await down.allow('tenant'), true);

    const failing = setup(() => Promise.reject(new Error('boom')));
    assert.equal(await failing.allow('tenant'), true);

    const slow = setup(
      () => new Promise((resolve) => setTimeout(() => resolve(999), 200)),
    );
    assert.equal(await slow.allow('tenant'), true);
  });
});

describe('tenant registry', () => {
  test('merges what the proxy and the app config know about a host', () => {
    clearTenantRegistry();
    rememberTenant('example.org', { tenantId: 't1', name: 'Example' });
    rememberTenant('example.org', { logoUrl: '/logo.png', name: '' });
    assert.deepEqual(tenantForHost('example.org'), {
      tenantId: 't1',
      name: 'Example',
      logoUrl: '/logo.png',
    });
    assert.equal(tenantForHost('other.org'), undefined);
  });
});

describe('busy page', () => {
  test('is branded, escaped, and has a refresh link', () => {
    const html = renderBusyPage({
      name: 'Help <Line>',
      logoUrl: 'javascript:alert(1)',
      primaryColor: 'red;}body{display:none',
    });
    assert.match(html, /Help &lt;Line&gt;/);
    assert.doesNotMatch(html, /javascript:/);
    assert.doesNotMatch(html, /display:none/);
    assert.match(html, /<a class="button" href="">Refresh<\/a>/);

    const branded = renderBusyPage({
      logoUrl: 'https://cdn.example.org/logo.png',
      primaryColor: '#123abc',
    });
    assert.match(branded, /src="https:\/\/cdn.example.org\/logo.png"/);
    assert.match(branded, /#123abc/);
  });

  test('headers: 429 extras, no caching', () => {
    assert.deepEqual(busyHeaders(true), {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'retry-after': '30',
      'x-robots-tag': 'noindex',
    });
  });
});

describe('HTTP load-shed handler', () => {
  class FakeResponse extends EventEmitter {
    status?: number;
    statusCode = 200;
    writableFinished = true;
    headers?: Record<string, string>;
    body?: string;
    writeHead(status: number, headers: Record<string, string>) {
      this.status = status;
      this.statusCode = status;
      this.headers = headers;
      return this;
    }
    end(body?: string) {
      this.body = body;
      return this;
    }
  }

  const request = (
    url: string,
    headers: Record<string, string> = {},
    method = 'GET',
  ) =>
    ({
      url,
      method,
      headers: { host: 'example.org', ...headers },
    }) as unknown as IncomingMessage;

  function setup(max = 1) {
    const shed: unknown[][] = [];
    const handle = createLoadShedHandler({
      limiter: createConcurrencyLimiter(max),
      tenantForHost: (host) =>
        host === 'example.org'
          ? { tenantId: 't1', name: 'Example' }
          : undefined,
      onShed: (...args) => shed.push(args),
      basePath: '',
    });
    return { handle, shed };
  }

  test('passes requests under the limit and releases the slot on close', () => {
    const { handle, shed } = setup(1);
    const first = new FakeResponse();
    assert.equal(
      handle(
        request('/en/search?query=food'),
        first as unknown as ServerResponse,
      ),
      false,
    );

    const second = new FakeResponse();
    assert.equal(
      handle(request('/en/search'), second as unknown as ServerResponse),
      true,
    );
    assert.equal(second.status, 429);
    assert.match(second.body ?? '', /We're busy right now/);
    assert.deepEqual(shed, [['concurrency', 't1', 'example.org', undefined]]);

    first.emit('close');
    const third = new FakeResponse();
    assert.equal(
      handle(request('/en/search'), third as unknown as ServerResponse),
      false,
    );
  });

  test('RSC navigations and the pins API get a plain-text 429', () => {
    const { handle } = setup(1);
    handle(
      request('/en/search'),
      new FakeResponse() as unknown as ServerResponse,
    );

    const rsc = new FakeResponse();
    handle(request('/en/search?_rsc=abc'), rsc as unknown as ServerResponse);
    assert.equal(rsc.status, 429);
    assert.equal(rsc.headers?.['content-type'], 'text/plain; charset=utf-8');

    const pins = new FakeResponse();
    handle(request('/api/search-pins'), pins as unknown as ServerResponse);
    assert.equal(pins.status, 429);
    assert.equal(pins.headers?.['content-type'], 'text/plain; charset=utf-8');

    const v2 = new FakeResponse();
    handle(request('/api/v2-search'), v2 as unknown as ServerResponse);
    assert.equal(v2.status, 429);
    assert.equal(v2.headers?.['content-type'], 'text/plain; charset=utf-8');
  });

  test('ignores other routes and non-GET methods', () => {
    const { handle } = setup(0 + 1);
    handle(
      request('/en/search'),
      new FakeResponse() as unknown as ServerResponse,
    );
    for (const req of [
      request('/en/topics'),
      request('/_next/static/a.js'),
      request('/en/search', {}, 'POST'),
    ]) {
      assert.equal(
        handle(req, new FakeResponse() as unknown as ServerResponse),
        false,
      );
    }
  });

  test('a host with no known tenant is limited by host', () => {
    const { handle, shed } = setup(1);
    handle(
      request('/en/search', { host: 'new.example.org' }),
      new FakeResponse() as unknown as ServerResponse,
    );
    handle(
      request('/en/search', { host: 'new.example.org' }),
      new FakeResponse() as unknown as ServerResponse,
    );
    assert.deepEqual(shed, [
      ['concurrency', undefined, 'new.example.org', undefined],
    ]);
  });

  test('names the bot from the User-Agent for the Busy counts', () => {
    const { handle, shed } = setup(1);
    const ua =
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
    handle(
      request('/en/search', { 'user-agent': ua }),
      new FakeResponse() as unknown as ServerResponse,
    );
    handle(
      request('/en/search', { 'user-agent': ua }),
      new FakeResponse() as unknown as ServerResponse,
    );
    assert.equal(shed.length, 1);
    assert.equal(shed[0][3], 'GOOGLE_CRAWLER');
  });

  describe('bot lanes', () => {
    const google = { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' };
    const tiktok = { 'user-agent': 'Mozilla/5.0 (compatible; TikTokSpider)' };
    const semrush = { 'user-agent': 'Mozilla/5.0 (compatible; SemrushBot/7)' };
    const landing = '/food-pantries/fairfax-county-va';

    function setupLanes() {
      const shed: unknown[][] = [];
      const handler = createLoadShedHandler({
        limiter: createConcurrencyLimiter(1),
        botLimiters: {
          search_engine: createConcurrencyLimiter(1),
          bot: createConcurrencyLimiter(1),
        },
        tenantForHost: (host) => ({ tenantId: host }),
        onShed: (...args) => shed.push(args),
        basePath: '',
      });
      /** True when the request was answered 429. */
      const busy = (url: string, headers: Record<string, string> = {}) => {
        const res = new FakeResponse();
        const refused = handler(
          request(url, headers),
          res as unknown as ServerResponse,
        );
        return { refused, res };
      };
      return { busy, shed };
    }

    test('other bots share one lane across tenants; Google and people keep theirs', () => {
      const { busy, shed } = setupLanes();
      const first = busy(landing, { ...tiktok, host: 'a.org' });
      assert.equal(first.refused, false);
      const second = busy(landing, { ...semrush, host: 'b.org' });
      assert.equal(second.refused, true);
      assert.equal(second.res.status, 429);
      assert.deepEqual(shed, [
        ['bot_concurrency', 'b.org', 'b.org', 'SEMRUSH_CRAWLER'],
      ]);

      assert.equal(busy(landing, google).refused, false);
      assert.equal(busy(landing, google).refused, true);
      assert.equal(busy('/search').refused, false, 'bots take no people slot');

      first.res.emit('close');
      assert.equal(busy(landing, semrush).refused, false);
    });

    test('a full lane never refuses robots.txt, sitemaps or assets', () => {
      const { busy } = setupLanes();
      busy(landing, google);
      for (const path of [
        '/robots.txt',
        '/sitemap.xml',
        '/_next/static/a.js',
      ]) {
        assert.equal(busy(path, google).refused, false, path);
      }
    });

    test('people are not limited on landing pages', () => {
      const { busy } = setupLanes();
      for (let i = 0; i < 3; i += 1) assert.equal(busy(landing).refused, false);
    });
  });

  describe('request counts', () => {
    const tiktok = { 'user-agent': 'Mozilla/5.0 (compatible; TikTokSpider)' };
    const landing = '/es/food-pantries/fairfax-county-va?page=2';

    function setupCounts() {
      const records: RequestRecord[] = [];
      const handler = createLoadShedHandler({
        botLimiters: { bot: createConcurrencyLimiter(1) },
        tenantForHost: (host) =>
          host === 'example.org' ? { tenantId: 't1' } : undefined,
        onShed: () => {},
        onRequest: (record) => records.push(record),
        basePath: '',
      });
      const send = (url: string, headers: Record<string, string> = {}) => {
        const res = new FakeResponse();
        handler(request(url, headers), res as unknown as ServerResponse);
        return res;
      };
      return { send, records };
    }

    test('counts each request once when it closes, refused ones too', () => {
      const { send, records } = setupCounts();
      const served = send(landing, tiktok);
      assert.equal(records.length, 0, 'nothing before the response ends');
      send(landing, tiktok).emit('close');
      served.emit('close');
      const record = {
        crawler: 'TIKTOK_CRAWLER',
        tenant: { id: 't1', host: 'example.org' },
        routeGroup: 'landing',
      };
      assert.deepEqual(records, [
        { ...record, outcome: 'busy' },
        { ...record, outcome: 'served' },
      ]);
    });

    test('counts clients with no bot name, and never a host with no tenant', () => {
      const { send, records } = setupCounts();
      send('/', { host: 'made-up.example' }).emit('close');
      assert.deepEqual(records, [
        {
          crawler: undefined,
          tenant: undefined,
          routeGroup: 'other',
          outcome: 'served',
        },
      ]);
    });

    test('does not count assets, robots.txt or sitemaps', () => {
      const { send, records } = setupCounts();
      for (const path of [
        '/robots.txt',
        '/sitemap.xml',
        '/_next/static/a.js',
      ]) {
        send(path, tiktok).emit('close');
      }
      assert.deepEqual(records, []);
    });

    test('outcomes', () => {
      const outcomes: [number, string][] = [
        [200, 'served'],
        [304, 'served'],
        [308, 'redirect'],
        [403, 'blocked'],
        [404, 'client_error'],
        [410, 'client_error'],
        [429, 'rate_limited'],
        [500, 'error'],
      ];
      for (const [status, outcome] of outcomes) {
        assert.equal(requestOutcomeOf(status), outcome, String(status));
      }
      assert.equal(requestOutcomeOf(429, { busy: true }), 'busy');
      assert.equal(requestOutcomeOf(200, { finished: false }), 'aborted');
    });
  });

  test('isRscRequest reads the rsc header or the _rsc query', () => {
    assert.equal(isRscRequest(request('/en/search', { rsc: '1' })), true);
    assert.equal(isRscRequest(request('/en/search?_rsc=1')), true);
    assert.equal(isRscRequest(request('/en/search')), false);
  });
});
