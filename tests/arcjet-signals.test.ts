import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  REQUEST_SIGNALS,
  buildArcjetRequest,
  clientClassOf,
  isEchoedCacheControl,
  requestFeatures,
  requestSignals,
  signalCountOf,
} from '../src/lib/arcjet';

const signalsOf = (headers: Record<string, string>) => {
  const { request, context } = buildArcjetRequest({
    headers: new Headers({ host: 'example.org', ...headers }),
    path: '/en/search/abc',
  });
  return requestFeatures(request.headers, context).signals;
};

/** A real Chrome opening a listing from the search results. */
const CHROME = {
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36',
  'sec-ch-ua': '"Google Chrome";v="157", "Chromium";v="157"',
  'sec-ch-ua-platform': '"Windows"',
  'accept-language': 'en-US,en;q=0.9',
  'sec-fetch-site': 'same-origin',
  'sec-fetch-mode': 'navigate',
  referer: 'https://example.org/en/search',
};

/** The request headers of a scraper seen in production (slow phase). */
const SCRAPER = {
  'user-agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.6998.208 Safari/537.36',
  'sec-ch-ua': '"Not:A-Brand";v="24", "Chromium";v="134"',
  'sec-ch-ua-platform': '"Linux"',
  'cache-control': 'private, max-age=1800, stale-while-revalidate=600',
  'sec-fetch-site': 'none',
  'sec-fetch-mode': 'navigate',
};

describe('requestSignals', () => {
  test('a real browser navigating in the site has no signals', () => {
    assert.deepEqual(signalsOf(CHROME), []);
  });

  test('the scraper: four bot signals', () => {
    assert.deepEqual(signalsOf(SCRAPER), [
      'chromium_brand_with_chrome_ua',
      'browser_ua_without_accept_language',
      'echoed_cache_control',
      'direct_navigation',
    ]);
  });

  test('returning and aj_signals come from the request context', () => {
    const signals = requestSignals({
      headers: new Headers(CHROME),
      checks: [],
      clientReturning: true,
      ajSignalsPresent: true,
    });
    assert.deepEqual(signals, ['returning', 'aj_signals']);
  });

  test('a check that is not a known signal is dropped', () => {
    const signals = requestSignals({
      headers: new Headers(CHROME),
      checks: ['headless', 'not_a_signal'],
      ajSignalsPresent: false,
    });
    assert.deepEqual(signals, ['headless']);
  });

  test('every emitted signal is in REQUEST_SIGNALS', () => {
    for (const s of signalsOf(SCRAPER)) {
      assert.ok((REQUEST_SIGNALS as readonly string[]).includes(s), s);
    }
  });
});

describe('isEchoedCacheControl', () => {
  for (const [value, expected] of [
    ['private, max-age=1800', true],
    ['Stale-While-Revalidate=60', true],
    ['s-maxage=10', true],
    ['public', true],
    ['max-age=0', false],
    ['no-cache', false],
    ['no-store', false],
    ['', false],
  ] as const) {
    test(`${JSON.stringify(value)} → ${expected}`, () => {
      assert.equal(isEchoedCacheControl(value), expected);
    });
  }

  test('no header', () => {
    assert.equal(isEchoedCacheControl(null), false);
  });
});

describe('signalCountOf', () => {
  test('buckets bot signals and ignores human ones', () => {
    assert.equal(signalCountOf([]), '0');
    assert.equal(signalCountOf(['returning', 'aj_signals']), '0');
    assert.equal(signalCountOf(['headless', 'returning']), '1');
    assert.equal(signalCountOf(['headless', 'direct_navigation']), '2');
    assert.equal(
      signalCountOf([
        'headless',
        'direct_navigation',
        'echoed_cache_control',
        'referer_path_empty',
      ]),
      '3+',
    );
  });
});

describe('clientClassOf', () => {
  test('a decision without an answer is unknown', () => {
    for (const conclusion of ['ERROR', 'THREW', 'SKIPPED', 'NO_CLIENT_IP']) {
      assert.equal(clientClassOf({ conclusion }), 'unknown', conclusion);
    }
  });

  test('a denied bot wins over everything', () => {
    assert.equal(
      clientClassOf({ conclusion: 'DENY', deniedBots: ['UNKNOWN_BOT'] }),
      'denied_bot',
    );
    assert.equal(
      clientClassOf({
        conclusion: 'DENIED_NOT_ENFORCED',
        deniedBots: ['AHREFS_CRAWLER'],
      }),
      'denied_bot',
    );
  });

  test('an allowed bot; ARCJET_SIGNALS alone is not one', () => {
    assert.equal(
      clientClassOf({ conclusion: 'ALLOW', allowedBots: ['GOOGLE_CRAWLER'] }),
      'allowed_bot',
    );
    assert.equal(
      clientClassOf({ conclusion: 'ALLOW', allowedBots: ['ARCJET_SIGNALS'] }),
      'unidentified',
    );
  });

  test('no bot identified, allowed or rate limited: unidentified', () => {
    assert.equal(clientClassOf({ conclusion: 'ALLOW' }), 'unidentified');
    assert.equal(
      clientClassOf({ conclusion: 'DENY', deniedBots: [] }),
      'unidentified',
    );
  });
});
