import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, describe, mock, test } from 'node:test';

const TENANT_ID = 'tenant-a';
const HOST = 'a.example.org';
const tenant = { id: TENANT_ID, trustedDomains: [{ domain: HOST }] };

let searchSettings: Record<string, unknown>;

const resourceDirectory = () => ({
  tenant,
  brand: { name: 'A', theme: { primaryColor: '#000', borderRadius: '4px' } },
  search: { map: { center: '[0,0]', zoom: 7 }, texts: {}, searchSettings },
});

const payload = {
  find: async ({ collection }: { collection: string }) => ({
    docs: [collection === 'tenants' ? tenant : resourceDirectory()],
  }),
};
Object.assign(globalThis, { testPayload: payload });

const PAYLOAD_STUB =
  'export const getPayloadSingleton = async () => globalThis.testPayload;';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith('/getPayloadSingleton')) {
      return {
        url: `data:text/javascript,${encodeURIComponent(PAYLOAD_STUB)}`,
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});

const { cacheService } = await import('../src/cacheService');
const store = new Map<string, string | Buffer>();
const matches = (pattern: string) => (key: string) =>
  key.startsWith(pattern.replace(/\*$/, ''));
mock.method(cacheService, 'getBuffer', async (key: string) => {
  const value = store.get(key);
  return value === undefined ? null : Buffer.from(value);
});
mock.method(
  cacheService,
  'set',
  async (key: string, value: string | Buffer) => {
    store.set(key, value);
  },
);
mock.method(cacheService, 'del', async (key: string) => {
  store.delete(key);
});
mock.method(cacheService, 'delPattern', async (pattern: string) => {
  const keys = [...store.keys()].filter(matches(pattern));
  keys.forEach((key) => store.delete(key));
  return keys.length;
});

const APP_ONLY_WIDGET_ROUTE: string =
  '../src/app/(app)/api/search-config/[tenantId]/[locale]/route';
const { GET } = await import(APP_ONLY_WIDGET_ROUTE);
const { buildAppConfig } =
  await import('../src/app/(app)/shared/utils/buildAppConfig');
const { clearMemoryCache } = await import('../src/utilities/withCache');
const directoryHook =
  await import('../src/payload/collections/ResourceDirectories/hooks/revalidateCache');
const tenantHook =
  await import('../src/payload/collections/Tenants/hooks/revalidateCache');

async function widgetConfig() {
  const response = await GET(undefined as never, {
    params: Promise.resolve({ tenantId: TENANT_ID, locale: 'en' }),
  });
  return response.json();
}

async function siteSearch() {
  return (await buildAppConfig(HOST, 'en')).search;
}

beforeEach(() => {
  store.clear();
  clearMemoryCache();
  searchSettings = {
    radiusSelectValues: [{ value: 5 }],
    defaultRadius: 5,
    searchEngine: 'hybrid',
    resultsLimit: 50,
  };
});

describe('search settings of the site and the widget', () => {
  test('are equal for a directory that sets them', async () => {
    const widget = await widgetConfig();
    const site = await siteSearch();

    assert.deepEqual(
      widget.radiusSelectValues,
      site.radiusOptions.map(({ value }) => value),
    );
    assert.equal(widget.defaultRadius, site.defaultRadius);
    assert.equal(widget.searchEngine, site.searchEngine);
    assert.equal(widget.resultsLimit, site.resultsLimit);
  });

  test('both start at 10 miles when the directory sets no radius', async () => {
    searchSettings = {};
    const widget = await widgetConfig();
    const site = await siteSearch();

    assert.equal(widget.defaultRadius, 10);
    assert.equal(site.defaultRadius, 10);
    assert.deepEqual(widget.radiusSelectValues, []);
    assert.equal(widget.searchEngine, site.searchEngine);
    assert.equal(widget.resultsLimit, site.resultsLimit);
  });

  test('both keep any distance when the directory sets 0', async () => {
    searchSettings = { defaultRadius: 0 };
    const widget = await widgetConfig();
    const site = await siteSearch();

    assert.equal(widget.defaultRadius, 0);
    assert.equal(site.defaultRadius, 0);
  });
});

describe('a CMS save changes the widget answer', () => {
  test('after a Resource Directory save', async () => {
    assert.equal((await widgetConfig()).defaultRadius, 5);
    searchSettings.defaultRadius = 25;

    await directoryHook.revalidateCache({
      doc: { tenant: TENANT_ID } as never,
    });

    assert.equal((await widgetConfig()).defaultRadius, 25);
  });

  test('after a Tenant save', async () => {
    assert.equal((await widgetConfig()).defaultRadius, 5);
    searchSettings.defaultRadius = 25;

    await tenantHook.revalidateCache({ doc: tenant as never });
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal((await widgetConfig()).defaultRadius, 25);
  });
});
