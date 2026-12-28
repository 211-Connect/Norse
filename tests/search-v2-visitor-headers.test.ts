import assert from 'node:assert/strict';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createRequire, registerHooks } from 'node:module';
import test, { after, beforeEach } from 'node:test';

const received: IncomingHttpHeaders[] = [];
const SEARCH_ID = '019a0000-0000-7000-8000-000000000001';
let cacheStatus = 'MISS';
const body = {
  search: { hits: { total: 1, hits: [{ _id: 'a' }] } },
  intent: { query: 'food', needs: [], urgency: {} },
  clarification: { rules_version: '1', questions: [] },
  model_version: null,
  rules_version: '1',
};
const stub = createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  if (!req.url?.startsWith('/v2/search')) {
    res.end(JSON.stringify({ id: 't', api: { apiKey: 'stub' } }));
    return;
  }
  received.push(req.headers);
  res.setHeader('x-search-id', SEARCH_ID);
  res.setHeader('cf-cache-status', cacheStatus);
  res.end(JSON.stringify(body));
});
await new Promise<void>((done) => stub.listen(0, done));
const apiUrl = `http://127.0.0.1:${(stub.address() as AddressInfo).port}`;
after(() => stub.close());
process.env.API_URL = apiUrl;
process.env.PAYLOAD_CMS_URL = apiUrl;
process.env.PAYLOAD_API_ROUTE_SECRET = 'stub';

process.env.ARCJET_ENFORCED_HOSTS = 'enforced.test';
process.env.ARCJET_E2E_BYPASS_TOKEN =
  'e2e-bypass-token-for-unit-tests-0123456789';

const stubs = globalThis as unknown as {
  arcjetDecision: { conclusion: string; allowedBots?: string[] };
};
const arcjetLib = new URL('../src/lib/arcjet/index.ts', import.meta.url).href;
const fakeArcjet = `data:text/javascript,
export * from '${arcjetLib}';
export const arcjetProtect = async () =>
  ({ denied: false, timing: { durationMs: 1 }, ...globalThis.arcjetDecision });`;
registerHooks({
  resolve: (specifier, context, next) =>
    specifier === '@/lib/arcjet' && context.parentURL?.includes('arcjet-page')
      ? { url: fakeArcjet, shortCircuit: true }
      : next(specifier, context),
});

const load = createRequire(import.meta.url);
load('next/server').after = () => {};

let incoming = new Headers();
const nextHeaders = load('next/headers');
nextHeaders.headers = async () => incoming;
nextHeaders.cookies = async () => ({
  get: (name: string) =>
    ({
      'session-id': { value: SEARCH_ID },
      'user-coords': { value: '-120.51_46.6' },
    })[name],
});

const { decideRoute } = await import('../src/lib/arcjet-page');
const { E2E_BYPASS_HEADER } = await import('../src/lib/arcjet');
const { handleV2SearchRequest } =
  await import('../src/app/(app)/features/search/v2/v2-search-handler');
const { fetchV2 } =
  await import('../src/app/(app)/features/search/v2/use-v2-search');
const { rememberShownSearch, v2RefinementOf, v2VisitorRequestHeaders } =
  await import('../src/app/(app)/features/search/v2/v2-visitor-client');

const VISITOR = [
  'x-session-id',
  'x-surface',
  'x-user-coords',
  'x-parent-request-id',
  'x-refinement-type',
];
const capture = (path: string) =>
  console.log(
    `CAPTURE ${path}: ${Object.keys(received.at(-1) ?? {})
      .filter((name) => name.startsWith('x-'))
      .join(', ')}`,
  );
const sent = () => VISITOR.filter((name) => received.at(-1)?.[name]);

const callRoute = (headers: Headers) => {
  incoming = headers;
  return handleV2SearchRequest(
    { nextUrl: { searchParams: new URLSearchParams('query=food') }, headers },
    {
      fetch,
      getConfig: async () => ({
        tenantId: 't',
        featureFlags: { enableV2Api: true },
        i18n: { locales: ['en'] },
      }),
      getApiKey: async () => 'key',
      apiUrl,
      decide: () => decideRoute('/api/v2-search'),
    },
  );
};

beforeEach(() => {
  received.length = 0;
  cacheStatus = 'MISS';
  stubs.arcjetDecision = { conclusion: 'ALLOW' };
  rememberShownSearch('', undefined);
});

test('the route sends visitor headers and returns the search id', async () => {
  const response = await callRoute(v2VisitorRequestHeaders('query=food'));
  capture('/api/v2-search');
  assert.deepEqual(sent(), ['x-session-id', 'x-surface', 'x-user-coords']);
  assert.equal(response.headers.get('x-search-id'), SEARCH_ID);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
});

test('an answer sends the parent id and answered_questions', async () => {
  rememberShownSearch('query=food', SEARCH_ID);
  await callRoute(v2VisitorRequestHeaders('query=food&needs=N-FOO'));
  assert.equal(received.at(-1)?.['x-parent-request-id'], SEARCH_ID);
  assert.equal(received.at(-1)?.['x-refinement-type'], 'answered_questions');
});

const searchFrom = async (host: string, extra: Record<string, string> = {}) => {
  const headers = v2VisitorRequestHeaders('query=food');
  for (const [name, value] of Object.entries({ host, ...extra })) {
    headers.set(name, value);
  }
  await callRoute(headers);
  return received.at(-1)?.['x-bot-verdict'];
};

test('the route sends the verdict of an allowed visitor', async () => {
  assert.equal(await searchFrom('enforced.test'), 'allow');
  capture('/api/v2-search, enforced host');
});

test('the route labels an allowed crawler as a bot', async () => {
  stubs.arcjetDecision = {
    conclusion: 'ALLOW',
    allowedBots: ['GOOGLE_CRAWLER'],
  };
  assert.equal(await searchFrom('enforced.test'), 'bot');
});

test('the route reports an Arcjet error', async () => {
  stubs.arcjetDecision = { conclusion: 'ERROR' };
  assert.equal(await searchFrom('enforced.test'), 'error');
});

test('no verdict on an observe-only host, the e2e bypass or no decision', async () => {
  assert.equal(await searchFrom('observed.test'), undefined);
  assert.equal(
    await searchFrom('enforced.test', {
      [E2E_BYPASS_HEADER]: process.env.ARCJET_E2E_BYPASS_TOKEN!,
    }),
    undefined,
  );
  stubs.arcjetDecision = { conclusion: 'SKIPPED' };
  assert.equal(await searchFrom('enforced.test'), undefined);
});

test('the crisis check sends no visitor headers', async () => {
  const original = globalThis.fetch;
  let init: RequestInit | undefined;
  globalThis.fetch = (async (_url: unknown, options?: RequestInit) => {
    init = options;
    return Response.json(body);
  }) as typeof fetch;
  await fetchV2('t', 'query=food', 1, 'en');
  globalThis.fetch = original;
  assert.equal(init?.headers, undefined);
  await callRoute(new Headers({ host: 'enforced.test' }));
  assert.deepEqual(sent(), []);
  assert.equal(received.at(-1)?.['x-bot-verdict'], undefined);
});

test('the page load sends visitor headers and keeps the search id', async () => {
  const { fetchV2Server } =
    await import('../src/app/(app)/features/search/v2/v2-server');
  incoming = new Headers({ 'x-norse-surface': 'website' });
  const answer = await fetchV2Server(
    new URLSearchParams('query=food'),
    't',
    'en',
    null,
    { searchId: SEARCH_ID, refinementType: 'refine' },
  );
  capture('page load');
  assert.deepEqual(sent(), VISITOR);
  assert.equal(answer?.search_id, SEARCH_ID);
});

test('a search id replayed by a shared cache is dropped', async () => {
  cacheStatus = 'HIT';
  const response = await callRoute(v2VisitorRequestHeaders('query=food'));
  assert.equal(response.headers.get('x-search-id'), null);
});

test('the refinement type follows what changed', () => {
  const of = (after: string) => v2RefinementOf('query=food&distance=5', after);
  assert.equal(of('query=food&distance=5&page=2'), 'next_page');
  assert.equal(of('query=food&distance=25'), 'widened_distance');
  assert.equal(of('query=food&distance=5&sort=name'), 'refine');
  assert.equal(of('query=rent&distance=5'), undefined);
  assert.equal(
    v2RefinementOf(
      'query=food&needs=N-FOO&tabs=need&include_pins=true',
      'query=food&needs=N-FOO&page=2&need_tab=N-FOO',
    ),
    'next_page',
  );
  assert.equal(
    v2RefinementOf('taxonomy=BD&include_pins=true', 'taxonomy=BH'),
    undefined,
  );
});
