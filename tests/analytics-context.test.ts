// Context headers for Norse-API's analytics events (ISS-2922, docs/analytics-context-headers.md): what the
// proxy reads from the request, what it forwards to the render, and the Arcjet verdict.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { i18nRouter } from 'next-i18n-router';
import { NextRequest } from 'next/server';

import {
  REFERRER_HOST_REQUEST_HEADER,
  SURFACE_REQUEST_HEADER,
  UTM_SOURCE_REQUEST_HEADER,
  UTM_SOURCE_MAX_LENGTH,
  WIDGET_ID_MAX_LENGTH,
  WIDGET_ID_REQUEST_HEADER,
  analyticsRequestContextOf,
  botVerdictOf,
  decodeHeaderValue,
  encodeHeaderValue,
  readAnalyticsRequestContext,
  pageCallContextOf,
  referrerHostOf,
  setAnalyticsContextRequestHeaders,
  surfaceOf,
  utmSourceOf,
  widgetIdOf,
} from '../src/lib/analytics-context/context';
import type { ArcjetProtectResult } from '../src/lib/arcjet';

const params = (search: string) => new URLSearchParams(search);

describe('widgetIdOf', () => {
  test('trimmed; nothing when missing, empty or too long', () => {
    const longest = 'w'.repeat(WIDGET_ID_MAX_LENGTH);
    assert.equal(widgetIdOf(params('?widgetId=%20w-1%20')), 'w-1');
    assert.equal(widgetIdOf(params(`?widgetId=${longest}`)), longest);
    assert.equal(widgetIdOf(params(`?widgetId=${longest}w`)), undefined);
    assert.equal(widgetIdOf(params('?widgetId=%20')), undefined);
    assert.equal(widgetIdOf(params('?query=food')), undefined);
  });
});

describe('surfaceOf', () => {
  test('widget only with a non-empty widgetId', () => {
    assert.equal(surfaceOf(params('?widgetId=abc&query=food')), 'widget');
    assert.equal(surfaceOf(params('?widgetId=')), 'website');
    assert.equal(surfaceOf(params('?widgetId=%20')), 'website');
    assert.equal(surfaceOf(params('?query=food')), 'website');
    assert.equal(surfaceOf(params('')), 'website');
  });
});

describe('utmSourceOf', () => {
  test('trimmed, cut, undefined when empty', () => {
    assert.equal(utmSourceOf(params('?utm_source=%20yakima%20')), 'yakima');
    assert.equal(utmSourceOf(params('?utm_source=')), undefined);
    assert.equal(utmSourceOf(params('?query=x')), undefined);
    assert.equal(
      utmSourceOf(params(`?utm_source=${'a'.repeat(300)}`))?.length,
      UTM_SOURCE_MAX_LENGTH,
    );
  });
});

describe('pageCallContextOf (ISS-3146)', () => {
  test('surface, widget id and utm_source from the calling page on the same host', () => {
    assert.deepEqual(
      pageCallContextOf(
        'https://www.wa211.org/search?query=food&widgetId=w1&utm_source=news',
        'wa211.org',
      ),
      { surface: 'widget', widgetId: 'w1', utmSource: 'news' },
    );
    assert.deepEqual(
      pageCallContextOf('http://localhost:3000/search?q=x', 'localhost:3000'),
      { surface: 'website', widgetId: undefined, utmSource: undefined },
    );
  });

  test('no, malformed or foreign Referer: website only, never a referring site', () => {
    assert.deepEqual(pageCallContextOf(null, 'wa211.org'), {
      surface: 'website',
    });
    assert.deepEqual(pageCallContextOf('not a url', 'wa211.org'), {
      surface: 'website',
    });
    assert.deepEqual(
      pageCallContextOf(
        'https://evil.example/search?widgetId=w1&utm_source=x',
        'wa211.org',
      ),
      { surface: 'website' },
    );
  });
});

describe('referrerHostOf', () => {
  test('host of another site, lower case, never the path', () => {
    assert.equal(
      referrerHostOf('https://www.Google.com/search?q=food', 'wa211.org'),
      'www.google.com',
    );
    assert.equal(
      referrerHostOf('http://partner.example:8080/x', 'wa211.org'),
      'partner.example',
    );
  });

  test('none for the own host, with or without www. and port', () => {
    assert.equal(
      referrerHostOf('https://wa211.org/search', 'wa211.org'),
      undefined,
    );
    assert.equal(
      referrerHostOf('https://www.wa211.org/', 'wa211.org'),
      undefined,
    );
    assert.equal(
      referrerHostOf('https://wa211.org/', 'www.wa211.org'),
      undefined,
    );
    assert.equal(
      referrerHostOf(
        'http://tenant.localhost:3000/en',
        'tenant.localhost:3000',
      ),
      undefined,
    );
  });

  test('none for missing, malformed or non-http referers', () => {
    assert.equal(referrerHostOf(null, 'wa211.org'), undefined);
    assert.equal(referrerHostOf('', 'wa211.org'), undefined);
    assert.equal(referrerHostOf('not a url', 'wa211.org'), undefined);
    assert.equal(
      referrerHostOf('android-app://com.google.android.gm/', 'wa211.org'),
      undefined,
    );
  });
});

describe('proxy headers', () => {
  const ORIGIN = 'https://wa211.org';

  function forward(path: string, headers: Record<string, string> = {}) {
    const request = new NextRequest(new URL(path, ORIGIN), { headers });
    setAnalyticsContextRequestHeaders(
      request.headers,
      analyticsRequestContextOf({
        search: request.nextUrl.search,
        referer: request.headers.get('referer'),
        host: 'wa211.org',
      }),
    );
    const response = i18nRouter(request, {
      defaultLocale: 'en',
      locales: ['en', 'es'],
    });
    const forwarded = (name: string) =>
      response.headers.get(`x-middleware-request-${name}`);
    return { request, forwarded };
  }

  test('an arrival from the widget, with utm_source, from another site', () => {
    const { forwarded } = forward(
      '/search?widgetId=w1&utm_source=yakima-health&query=food',
      { referer: 'https://tenant-site.example/help' },
    );
    assert.equal(forwarded(SURFACE_REQUEST_HEADER), 'widget');
    assert.equal(forwarded(WIDGET_ID_REQUEST_HEADER), 'w1');
    assert.equal(forwarded(UTM_SOURCE_REQUEST_HEADER), 'yakima-health');
    assert.equal(
      forwarded(REFERRER_HOST_REQUEST_HEADER),
      'tenant-site.example',
    );
  });

  test('client-sent values are replaced or removed', () => {
    const { forwarded } = forward('/search?query=food', {
      [SURFACE_REQUEST_HEADER]: 'widget',
      [WIDGET_ID_REQUEST_HEADER]: 'forged',
      [UTM_SOURCE_REQUEST_HEADER]: 'forged',
      [REFERRER_HOST_REQUEST_HEADER]: 'forged.example',
      referer: 'https://wa211.org/',
    });
    assert.equal(forwarded(SURFACE_REQUEST_HEADER), 'website');
    assert.equal(forwarded(WIDGET_ID_REQUEST_HEADER), null);
    assert.equal(forwarded(UTM_SOURCE_REQUEST_HEADER), null);
    assert.equal(forwarded(REFERRER_HOST_REQUEST_HEADER), null);
  });

  test('utm_source is always forwarded percent-encoded and read back as the original', () => {
    const cases: [search: string, encoded: string, original: string][] = [
      ['?utm_source=sms', 'sms', 'sms'],
      ['?utm_source=yakima+health', 'yakima%20health', 'yakima health'],
      ['?utm_source=caf%C3%A9', 'caf%C3%A9', 'café'],
      ['?utm_source=50%25off', '50%25off', '50%off'],
      ['?utm_source=a%0D%0Ax-evil%3A1', 'a%0D%0Ax-evil%3A1', 'a\r\nx-evil:1'],
    ];
    for (const [search, encoded, original] of cases) {
      const { request } = forward(`/search${search}`);
      assert.equal(request.headers.get(UTM_SOURCE_REQUEST_HEADER), encoded);
      assert.equal(
        readAnalyticsRequestContext(request.headers).utmSource,
        original,
      );
    }
  });

  test('widgetId is forwarded percent-encoded and read back as the original', () => {
    const { request } = forward('/search?widgetId=caf%C3%A9%201');
    assert.equal(
      request.headers.get(WIDGET_ID_REQUEST_HEADER),
      'caf%C3%A9%201',
    );
    assert.equal(
      readAnalyticsRequestContext(request.headers).widgetId,
      'café 1',
    );
  });

  test('an invalid encoding reads back as no utm_source', () => {
    assert.equal(decodeHeaderValue('50%off'), undefined);
    assert.equal(decodeHeaderValue(''), undefined);
    assert.equal(decodeHeaderValue(null), undefined);
    assert.equal(encodeHeaderValue('żółw'), '%C5%BC%C3%B3%C5%82w');
  });

  test('the render reads them back; unknown surface is website', () => {
    const { request } = forward('/search?utm_source=sms', {
      referer: 'https://t.co/x',
    });
    assert.deepEqual(readAnalyticsRequestContext(request.headers), {
      surface: 'website',
      widgetId: undefined,
      utmSource: 'sms',
      referrerHost: 't.co',
    });
    assert.equal(
      readAnalyticsRequestContext(
        new Headers({ [SURFACE_REQUEST_HEADER]: 'api' }),
      ).surface,
      'website',
    );
  });
});

describe('botVerdictOf', () => {
  const result = (r: Partial<ArcjetProtectResult>) =>
    ({ denied: false, ...r }) as ArcjetProtectResult;

  test('allow for a request with no crawler, ARCJET_SIGNALS included', () => {
    assert.equal(botVerdictOf(result({ conclusion: 'ALLOW' })), 'allow');
    assert.equal(
      botVerdictOf(
        result({ conclusion: 'ALLOW', allowedBots: ['ARCJET_SIGNALS'] }),
      ),
      'allow',
    );
  });

  test('bot for a crawler the policy allows', () => {
    assert.equal(
      botVerdictOf(
        result({
          conclusion: 'ALLOW',
          allowedBots: ['ARCJET_SIGNALS', 'GOOGLE_CRAWLER'],
        }),
      ),
      'bot',
    );
  });

  test('challenge, error, and nothing without a decision', () => {
    assert.equal(
      botVerdictOf(result({ conclusion: 'CHALLENGE' })),
      'challenge',
    );
    assert.equal(botVerdictOf(result({ conclusion: 'ERROR' })), 'error');
    assert.equal(botVerdictOf(result({ conclusion: 'THREW' })), 'error');
    assert.equal(botVerdictOf(result({ conclusion: 'SKIPPED' })), undefined);
    assert.equal(
      botVerdictOf(result({ conclusion: 'NO_CLIENT_IP' })),
      undefined,
    );
  });
});
