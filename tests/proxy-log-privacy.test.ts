import assert from 'node:assert/strict';
import { afterEach, describe, mock, test } from 'node:test';

import { NextRequest } from 'next/server';

import { proxy } from '../src/proxy';

const SEARCH =
  'query=eviction+help(urgent)&query_label=rent&coords=-93.26,44.97';
const CLIENT = {
  referer: `https://tenant.example/en/search?${SEARCH}`,
  'x-forwarded-for': '203.0.113.77, 2001:db8:abcd:12::9',
  'user-agent': 'test-agent',
};

afterEach(() => mock.restoreAll());

async function logOf(
  event: string,
  host: string,
  {
    path = `/en/search?${SEARCH}`,
    method = 'GET',
    headers = {},
  }: {
    path?: string;
    method?: string;
    headers?: Record<string, string>;
  } = {},
): Promise<{ line: string; entry: Record<string, unknown> }> {
  const lines: string[] = [];
  for (const sink of ['log', 'warn', 'error', 'debug'] as const) {
    mock.method(console, sink, (line: unknown) => lines.push(String(line)));
  }
  await proxy(
    new NextRequest(new URL(path, `https://${host}`), {
      method,
      headers: { ...CLIENT, host, ...headers },
    }),
  );
  const line = lines.find((l) => l.includes(`"event":"${event}"`));
  assert.ok(line, `no ${event} line in ${lines.join('\n')}`);
  return { line, entry: JSON.parse(line) };
}

function assertPrivate(line: string) {
  for (const secret of ['eviction', 'urgent', 'rent', '44.97']) {
    assert.ok(!line.includes(secret), `search text "${secret}" in ${line}`);
  }
  for (const address of ['203.0.113.77', 'abcd:12', '198.51.100.23']) {
    assert.ok(!line.includes(address), `client address in ${line}`);
  }
}

describe('proxy warnings hold no search text and no full IP address', () => {
  test('a blocked request', async () => {
    const { line, entry } = await logOf(
      'potentially_malicious_request_blocked',
      'blocked.example',
      { path: `/%5Blocale%5D/[locale]?${SEARCH}`, method: 'POST' },
    );
    assertPrivate(line);
    assert.equal(entry.referer, 'https://tenant.example/en/search');
    assert.equal(entry.xForwardedFor, '203.0.x.x, 2001:db8:x');
    assert.match(String(entry.url), /^https:\/\/blocked\.example\/[^?]+$/);
    assert.equal(entry.method, 'POST');
    assert.equal(entry.userAgent, 'test-agent');
  });

  test('a bad Origin header', async () => {
    const { line, entry } = await logOf(
      'invalid_origin_header_blocked',
      'origin.example',
      { headers: { origin: `nonsense?${SEARCH}` } },
    );
    assertPrivate(line);
    assert.equal(entry.url, 'https://origin.example/en/search');
  });

  test('the CMS is down', async () => {
    mock.method(globalThis, 'fetch', async () => {
      throw new Error(`connect failed for /en/search?${SEARCH}`);
    });
    const { line, entry } = await logOf(
      'tenant_basic_config_fetch_failed',
      'down.example',
    );
    assertPrivate(line);
    assert.equal(entry.url, 'https://down.example/en/search');
    assert.equal(entry.host, 'down.example');
  });

  test('a tenant with no locales', async () => {
    mock.method(globalThis, 'fetch', async () =>
      Response.json({ enabledLocales: [], defaultLocale: '' }),
    );
    const { line, entry } = await logOf(
      'tenant_basic_config_not_configured',
      'bare.example',
    );
    assertPrivate(line);
    assert.equal(entry.url, 'https://bare.example/en/search');
  });
});
