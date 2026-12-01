import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  readPageConfig,
  checkEngine,
  checkPredictResponse,
  buildPredictRequest,
} from '../scripts/ai-search-live-check/lib.mjs';
import { checkPredict } from '../scripts/ai-search-live-check/check.mjs';

const WA = 'bad518d2-c4f3-4e41-9692-17b48f2f384e';

test('readPageConfig reads escaped JSON', () => {
  const html = `x \\"searchEngine\\":\\"classic\\" y \\"tenantId\\":\\"${WA}\\" z`;
  assert.deepEqual(readPageConfig(html), {
    engines: ['classic'],
    tenantIds: [WA],
  });
});

test('readPageConfig reads unescaped JSON', () => {
  const html = `{"searchEngine": "ai_classification", "tenantId":"${WA}"}`;
  assert.deepEqual(readPageConfig(html), {
    engines: ['ai_classification'],
    tenantIds: [WA],
  });
});

test('readPageConfig returns empty arrays when none', () => {
  assert.deepEqual(readPageConfig('<html></html>'), {
    engines: [],
    tenantIds: [],
  });
});

const entry = {
  domain: 'search.wa211.org',
  tenantId: WA,
  engine: 'ai_classification',
};

test('checkEngine ok', () => {
  assert.equal(
    checkEngine(entry, { engines: ['ai_classification'], tenantIds: [WA] }),
    null,
  );
});

test('checkEngine catches the WA211 regression', () => {
  const r = checkEngine(entry, { engines: ['classic'], tenantIds: [WA] });
  assert.match(String(r), /classic/);
  assert.match(String(r), /search\.wa211\.org/);
});

test('checkEngine fails when no engine', () => {
  assert.match(
    String(checkEngine(entry, { engines: [], tenantIds: [WA] })),
    /no searchEngine in page/,
  );
});

test('checkEngine fails on more than one engine', () => {
  assert.notEqual(
    checkEngine(entry, {
      engines: ['ai_classification', 'classic'],
      tenantIds: [WA],
    }),
    null,
  );
});

test('checkEngine fails on tenant mismatch', () => {
  assert.match(
    String(
      checkEngine(entry, { engines: ['ai_classification'], tenantIds: ['x'] }),
    ),
    /tenant .* not in page/,
  );
});

test('checkPredictResponse', () => {
  assert.equal(checkPredictResponse('d', 200, { scenario: 'rent' }), null);
  assert.match(
    String(checkPredictResponse('d', 502, { scenario: 'rent' })),
    /502/,
  );
  assert.match(String(checkPredictResponse('d', 200, null)), /no scenario/);
  assert.match(String(checkPredictResponse('d', 200, {})), /no scenario/);
});

test('buildPredictRequest', () => {
  const r = buildPredictRequest({
    baseUrl: 'https://x.test/v1/',
    tenantId: WA,
    apiKey: 'k',
    query: 'help paying rent',
    locale: 'en',
  });
  assert.equal(
    r.url,
    `https://x.test/v1/search/predict?query=help%20paying%20rent&top_k=150&locale=en&tenant_id=${WA}`,
  );
  assert.deepEqual(r.headers, {
    'x-api-version': '1',
    'x-tenant-id': WA,
    'x-api-key': 'k',
    'accept-language': 'en',
    'user-agent': 'c211-ai-search-live-check',
  });
});

test('tenants.json is well formed', () => {
  const list = JSON.parse(
    readFileSync(
      new URL('../scripts/ai-search-live-check/tenants.json', import.meta.url),
      'utf8',
    ),
  );
  assert.ok(list.length > 0);
  for (const t of list) {
    assert.match(
      t.tenantId,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    assert.equal(typeof t.engine, 'string');
  }
  assert.equal(
    new Set(list.map((t: { domain: string }) => t.domain)).size,
    list.length,
  );
});

test('predict inputs missing: scheduled run fails, manual run only warns', async () => {
  const keep = { ...process.env };
  delete process.env.NORSE_API_BASE_URL;
  delete process.env.AI_LIVE_CHECK_API_KEY;
  const tenants = [
    { domain: 'a.example', tenantId: 'x', engine: 'ai_classification' },
  ];
  const log = console.log;
  console.log = () => {};
  try {
    process.env.GITHUB_EVENT_NAME = 'schedule';
    const scheduled: string[] = [];
    await checkPredict(tenants, scheduled);
    assert.equal(scheduled.length, 1);
    process.env.GITHUB_EVENT_NAME = 'workflow_dispatch';
    const manual: string[] = [];
    await checkPredict(tenants, manual);
    assert.equal(manual.length, 0);
  } finally {
    console.log = log;
    process.env = keep;
  }
});

test('page value cut at 30 chars is not read as an engine', () => {
  const html = '\\"searchEngine\\":\\"' + 'a'.repeat(40) + '\\"';
  assert.deepEqual(readPageConfig(html).engines, []);
});
