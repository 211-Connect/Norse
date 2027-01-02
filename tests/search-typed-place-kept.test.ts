import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { Window } from 'happy-dom';

const load = createRequire(import.meta.filename);
const SHARED = '../src/app/(app)/shared';
const replace = (specifier: string, exports: object) => {
  const id = load.resolve(specifier);
  load.cache[id] = {
    id,
    filename: id,
    loaded: true,
    exports,
  } as unknown as NodeJS.Module;
};

let lookedUp = '';
let type: (value: string) => void = () => undefined;

replace('next/font/google', { Open_Sans: () => ({ variable: '' }) });
replace('react-i18next', {
  useTranslation: () => ({ t: (key: string) => key }),
});
replace(`${SHARED}/hooks/use-app-config`, {
  useAppConfig: () => ({ search: {}, featureFlags: {} }),
});
replace(`${SHARED}/hooks/use-debounce`, {
  useDebounce: (value: string) => value,
});
replace(`${SHARED}/hooks/api/use-locations`, {
  firstPlaceIndex: () => 0,
  useLocations: (query: string) => {
    lookedUp = query;
    return { data: [], options: [], additionalLocations: [] };
  },
});
replace(`${SHARED}/components/search/use-my-location`, {
  useMyLocation: () => ({ available: false }),
});
replace(`${SHARED}/components/search/use-my-location-button`, {
  UseMyLocationButton: () => null,
});
replace(`${SHARED}/components/ui/autocomplete`, {
  FLOATING_LISTBOX_CLASSNAME: '',
  Autocomplete: ({ onInputChange }: { onInputChange: typeof type }) => {
    type = onInputChange;
    return null;
  },
});

const win = new Window({ url: 'https://tenant.test/en/search?query=food' });
Object.assign(globalThis, {
  window: win,
  document: win.document,
  HTMLElement: win.HTMLElement,
  HTMLInputElement: win.HTMLInputElement,
  IS_REACT_ACT_ENVIRONMENT: true,
});

const { act, createElement } = load('react') as typeof import('react');
const { createRoot } = load(
  'react-dom/client',
) as typeof import('react-dom/client');
const { createStore, Provider } = load('jotai') as typeof import('jotai');
const { DEFAULT_SEARCH_STATE, searchAtom } = load(
  `${SHARED}/store/search`,
) as typeof import('../src/app/(app)/shared/store/search');
const { LocationSearchBar } = load(
  `${SHARED}/components/search/location-search-bar`,
) as typeof import('../src/app/(app)/shared/components/search/location-search-bar');

const mountBar = async () => {
  const store = createStore();
  const root = createRoot(
    win.document.createElement('div') as unknown as HTMLElement,
  );
  await act(async () =>
    root.render(
      createElement(Provider, { store }, createElement(LocationSearchBar, {})),
    ),
  );
  await act(async () => type('400 Broad'));
  assert.equal(lookedUp, '400 Broad');
  return { store, root };
};

test('a place being typed is still looked up after the page writes the search of a new address', async () => {
  const { store, root } = await mountBar();
  await act(async () =>
    store.set(searchAtom, { ...DEFAULT_SEARCH_STATE, query: 'LV-1600' }),
  );
  assert.equal(lookedUp, '400 Broad');
  act(() => root.unmount());
});

test('a place set from elsewhere, such as "Use my location", replaces the place being typed', async () => {
  const { store, root } = await mountBar();
  await act(async () =>
    store.set(searchAtom, {
      ...DEFAULT_SEARCH_STATE,
      searchLocation: 'Olympia, Washington',
      prevSearchLocation: 'Olympia, Washington',
    }),
  );
  assert.equal(lookedUp, 'Olympia, Washington');
  act(() => root.unmount());
});
