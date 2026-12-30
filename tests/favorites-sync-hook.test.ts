import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { Window } from 'happy-dom';

const load = createRequire(import.meta.filename);
const replace = (specifier: string, exports: object) => {
  const id = load.resolve(specifier);
  load.cache[id] = {
    id,
    filename: id,
    loaded: true,
    exports,
  } as unknown as NodeJS.Module;
};

let result: 'exists' | 'failed' = 'failed';
let sends = 0;

replace('next-auth/react', {
  useSession: () => ({ status: 'authenticated' }),
});
replace('next/navigation', {
  usePathname: () => '/',
  useRouter: () => ({ refresh: () => {} }),
});
replace('../src/app/(app)/shared/hooks/use-app-config', {
  useAppConfig: () => ({ tenantId: 'tenant', featureFlags: {} }),
});
replace(
  '../src/app/(app)/shared/serverActions/favorites/syncLocalFavoriteList',
  {
    syncLocalFavoriteList: async () => {
      sends += 1;
      return result;
    },
  },
);

const { createElement } = load('react') as typeof import('react');
const { createRoot } = load(
  'react-dom/client',
) as typeof import('react-dom/client');
const { useSyncLocalFavoritesOnAuth } = load(
  '../src/app/(app)/shared/hooks/use-sync-local-favorites-on-auth',
) as typeof import('../src/app/(app)/shared/hooks/use-sync-local-favorites-on-auth');

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

async function untilSynced() {
  const deadline = Date.now() + 5000;
  while (sends === 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  await settle();
}

async function signInWithSavedFavorite() {
  const win = new Window({ url: 'https://tenant.test/' });
  Object.assign(globalThis, {
    window: win,
    document: win.document,
    Event: win.Event,
  });
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { locks: { request: (_: string, run: () => unknown) => run() } },
  });
  win.localStorage.setItem('local-favorites', '["a1"]');
  const Effect = () => {
    useSyncLocalFavoritesOnAuth();
    return null;
  };
  const root = createRoot(
    win.document.createElement('div') as unknown as Element,
  );
  root.render(createElement(Effect));
  await untilSynced();
  const kept = win.localStorage.getItem('local-favorites');
  root.unmount();
  return kept;
}

test('a failed sync keeps the saved favorites', async () => {
  result = 'failed';
  sends = 0;
  const kept = await signInWithSavedFavorite();
  assert.equal(sends, 1);
  assert.equal(kept, '["a1"]');
});

test('a successful sync removes the saved favorites from the browser', async () => {
  result = 'exists';
  sends = 0;
  const kept = await signInWithSavedFavorite();
  assert.equal(sends, 1);
  assert.ok(!kept || kept === '[]');
});
