import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { Window } from 'happy-dom';

import type { AutocompleteOption } from '../src/app/(app)/shared/components/ui/autocomplete/types';

const load = createRequire(import.meta.filename);
const SEARCH = '../src/app/(app)/shared/components/search';
const V2 = '../src/app/(app)/features/search/v2';
const replace = (specifier: string, exports: object) => {
  const id = load.resolve(specifier);
  load.cache[id] = {
    id,
    filename: id,
    loaded: true,
    exports,
  } as unknown as NodeJS.Module;
};

const written: Record<string, unknown>[] = [];
let pick: (option: AutocompleteOption) => void = () => undefined;

replace('next/font/google', { Open_Sans: () => ({ variable: '' }) });
replace('next/navigation', {
  useSearchParams: () => new URLSearchParams('query=food'),
  usePathname: () => '/en/search',
  useRouter: () => ({}),
});
replace('react-i18next', {
  useTranslation: () => ({ t: (key: string) => key }),
});
replace('../src/app/(app)/shared/hooks/use-flag', { useFlag: () => true });
replace('../src/app/(app)/shared/hooks/use-app-config', {
  useAppConfig: () => ({ search: {}, featureFlags: {}, brand: { theme: {} } }),
});
replace('../src/app/(app)/shared/hooks/use-search-location-payload', {
  useSearchLocationPayload: () => () => Promise.resolve({}),
});
replace(`${V2}/use-v2-search`, {
  useV2Search: () => ({ data: undefined, isFetching: false }),
  useV2Navigate: () => ({
    write: () => undefined,
    toResults: (changes: Record<string, unknown>) => written.push(changes),
  }),
});
replace(`${V2}/use-track-v2-search`, {
  useTrackV2Search: () => () => Promise.resolve(),
});
replace('../src/app/(app)/features/search/hooks/useNavigateAiSearch', {
  useNavigateAiSearch: () => () => true,
});
replace(`${SEARCH}/main-search-layout/main-search-layout-context`, {
  useMainSearchLayoutContext: () => ({ setSearch: () => undefined }),
});
replace(`${SEARCH}/location-search-bar`, {
  LocationSearchBar: () => 'place box',
});
replace(`${SEARCH}/use-need-suggestions`, {
  useNeedSuggestions: ({ onPick }: { onPick: typeof pick }) => {
    pick = onPick;
    return { comboboxProps: {}, list: null, dismiss: () => undefined };
  },
});

const win = new Window({ url: 'https://tenant.test/en/search?query=food' });
Object.assign(globalThis, {
  window: win,
  document: win.document,
  HTMLElement: win.HTMLElement,
  HTMLInputElement: win.HTMLInputElement,
  Element: win.Element,
  Node: win.Node,
  Event: win.Event,
  ResizeObserver: win.ResizeObserver,
  MutationObserver: win.MutationObserver,
  getComputedStyle: win.getComputedStyle.bind(win),
  requestAnimationFrame: win.requestAnimationFrame.bind(win),
  cancelAnimationFrame: win.cancelAnimationFrame.bind(win),
  IS_REACT_ACT_ENVIRONMENT: true,
});

const { act, createElement } = load('react') as typeof import('react');
const { createRoot } = load(
  'react-dom/client',
) as typeof import('react-dom/client');
const { SearchInlineBox } = load(
  `${SEARCH}/search-inline-box`,
) as typeof import('../src/app/(app)/shared/components/search/search-inline-box');

test('a topic picked on a site that still needs the place goes into the address, and the place box opens', async () => {
  const box = win.document.createElement('div');
  win.document.body.append(box);
  const root = createRoot(box as unknown as HTMLElement);
  await act(async () => root.render(createElement(SearchInlineBox)));

  await act(async () =>
    pick({
      value: 'Food Pantries',
      query: 'BD-1800.2000',
      queryType: 'taxonomy',
    }),
  );

  assert.match(box.textContent, /place box/);
  assert.equal(written.length, 1);
  assert.equal(written[0].query, 'BD-1800.2000');
  assert.equal(written[0].query_type, 'taxonomy');
  act(() => root.unmount());
});
