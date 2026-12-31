import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, mock, test } from 'node:test';

const HOST = 'a.example.org';

type SafeExit = Record<string, unknown> | null;
let defaultLocale: string;
let safeExits: Record<string, SafeExit>;

const payload = {
  find: async ({ locale }: { locale: string }) => ({
    docs: [
      {
        tenant: {
          id: 'tenant-a',
          defaultLocale,
          enabledLocales: ['en', 'es'],
        },
        brand: {
          name: 'A',
          theme: { primaryColor: '#000', borderRadius: '4px' },
        },
        search: {
          map: { center: '[0,0]', zoom: 7 },
          texts: {},
          searchSettings: {},
        },
        header: { safeExit: safeExits[locale] },
      },
    ],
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
mock.method(cacheService, 'getBuffer', async () => null);
mock.method(cacheService, 'set', async () => {});

const { buildAppConfig } =
  await import('../src/app/(app)/shared/utils/buildAppConfig');
const { clearMemoryCache } = await import('../src/utilities/withCache');

const safeExitIn = async (locale: string) =>
  (await buildAppConfig(HOST, locale)).header.safeExit;

const ENGLISH = {
  enabled: true,
  text: 'Safe Exit',
  url: 'https://weather.example',
  openInNewTab: true,
};

beforeEach(() => {
  clearMemoryCache();
  defaultLocale = 'en';
  safeExits = { en: ENGLISH };
});

for (const [name, own] of [
  ['no setting', null],
  ['an empty setting', { enabled: null }],
  ['the unticked box that a save writes', { enabled: false }],
] as const) {
  test(`a language with ${name} shows the Safe Exit of the default language`, async () => {
    safeExits.es = own;
    assert.deepEqual(await safeExitIn('es'), {
      enabled: true,
      text: 'Safe Exit',
      url: 'https://weather.example',
      target: '_blank',
    });
  });
}

test('a language that turns Safe Exit on keeps its own words and address', async () => {
  safeExits.es = {
    enabled: true,
    text: 'Salida segura',
    url: 'https://tiempo.example',
  };
  assert.deepEqual(await safeExitIn('es'), {
    enabled: true,
    text: 'Salida segura',
    url: 'https://tiempo.example',
    target: undefined,
  });
});

test('a language fills the words and address that it leaves empty', async () => {
  safeExits.es = { enabled: true, text: 'Salida segura' };
  assert.deepEqual(await safeExitIn('es'), {
    enabled: true,
    text: 'Salida segura',
    url: 'https://weather.example',
    target: '_blank',
  });
});

test('the default language of the client is the source, also when it is not English', async () => {
  defaultLocale = 'es';
  safeExits = { es: ENGLISH, en: null };
  assert.equal((await safeExitIn('en'))?.enabled, true);
});

test('a client without Safe Exit gets none in any language', async () => {
  safeExits = { en: { enabled: false }, es: null };
  assert.ok(!(await safeExitIn('es'))?.enabled);
  assert.ok(!(await safeExitIn('en'))?.enabled);
});
