import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { beforeEach, mock, test } from 'node:test';

const HOST = 'a.example.org';
const tenant = { id: 'tenant-a', trustedDomains: [{ domain: HOST }] };

let found: boolean;
let featureFlags: Record<string, boolean> | undefined;

const resourceDirectory = () => ({
  tenant,
  name: 'A',
  brand: { theme: {} },
  search: {
    map: { center: '[0,0]', zoom: 7 },
    texts: {},
    searchSettings: {},
  },
  featureFlags,
});

const payload = {
  find: async ({ collection }: { collection: string }) => ({
    docs: found
      ? [collection === 'tenants' ? tenant : resourceDirectory()]
      : [],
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

const { buildAppConfig } =
  await import('../src/app/(app)/shared/utils/buildAppConfig');
const { clearMemoryCache } = await import('../src/utilities/withCache');

const EXPECTED = new URL('./fixtures/app-config.json', import.meta.url);

async function config() {
  store.clear();
  clearMemoryCache();
  return JSON.parse(JSON.stringify(await buildAppConfig(HOST, 'en')));
}

beforeEach(() => {
  found = true;
  featureFlags = undefined;
});

async function allConfigs() {
  found = false;
  const missingSite = await config();
  found = true;
  const siteWithoutFlags = await config();
  const names = Object.keys(missingSite.featureFlags);
  featureFlags = Object.fromEntries(
    names.map((name) => [name, !missingSite.featureFlags[name]]),
  );
  const siteWithEveryFlagFlipped = await config();
  return { missingSite, siteWithoutFlags, siteWithEveryFlagFlipped };
}

test('the whole config of a missing site and of a real site', async () => {
  const actual = await allConfigs();
  if (process.env.WRITE_EXPECTED) {
    writeFileSync(EXPECTED, `${JSON.stringify(actual, null, 2)}\n`);
  }
  assert.ok(existsSync(EXPECTED));
  assert.deepEqual(actual, JSON.parse(readFileSync(EXPECTED, 'utf8')));
});
