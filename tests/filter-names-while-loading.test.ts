import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { Window } from 'happy-dom';

const load = createRequire(import.meta.filename);
const FILTERS = '../src/app/(app)/features/search/components/filter';
const replace = (specifier: string, exports: object) => {
  const id = load.resolve(specifier);
  load.cache[id] = {
    id,
    filename: id,
    loaded: true,
    exports,
  } as unknown as NodeJS.Module;
};

let waiting = false;

replace('next/font/google', { Open_Sans: () => ({ variable: '' }) });
replace('react-i18next', {
  useTranslation: () => ({ t: (key: string) => key }),
});
replace('../src/app/(app)/shared/hooks/use-flag', { useFlag: () => true });
replace('../src/app/(app)/features/search/context/search-results-context', {
  useSearchResults: () => ({ isLoadingResults: false }),
});
replace(`${FILTERS}/use-filter-actions`, {
  useFilterActions: () => ({
    isPending: false,
    isRequestPending: waiting,
    activeFilters: {},
    optionsLocked: false,
    applyFilters: () => undefined,
    toggleFilter: () => {
      waiting = true;
    },
  }),
});

const win = new Window({ url: 'https://tenant.test/' });
Object.assign(globalThis, {
  window: win,
  document: win.document,
  HTMLElement: win.HTMLElement,
  HTMLButtonElement: win.HTMLButtonElement,
  HTMLInputElement: win.HTMLInputElement,
  Element: win.Element,
  Node: win.Node,
  Event: win.Event,
  ResizeObserver: win.ResizeObserver,
  getComputedStyle: win.getComputedStyle.bind(win),
  IS_REACT_ACT_ENVIRONMENT: true,
});

const { act, createElement } = load('react') as typeof import('react');
const { createRoot } = load(
  'react-dom/client',
) as typeof import('react-dom/client');
const { Filters } = load(
  `${FILTERS}/filters`,
) as typeof import('../src/app/(app)/features/search/components/filter/filters');
const { ANSWER_SKELETON_DELAY_MS } = load(
  '../src/app/(app)/features/search/v2/results-loading',
) as typeof import('../src/app/(app)/features/search/v2/results-loading');

const bucket = (key: string) => ({ key, display: key, doc_count: 3 });
const props = {
  idPrefix: 'desktop',
  filterKeys: ['cost', 'days'],
  filters: {
    cost: { name: 'Cost', buckets: [bucket('Free'), bucket('Low cost')] },
    days: { name: 'Days', buckets: [bucket('Monday')] },
  },
  facetUiConfig: {
    excludedValues: new Map(),
    sortModes: new Map(),
    customValueOrders: new Map(),
  },
} as unknown as Parameters<typeof Filters>[0];

test('every clicked filter keeps its name until the new counts are there', async () => {
  const box = win.document.createElement('div');
  win.document.body.append(box);
  const root = createRoot(box as unknown as HTMLElement);
  const show = () =>
    act(async () => root.render(createElement(Filters, { ...props })));
  const grayNames = () =>
    [...box.querySelectorAll('[data-loading]')].map((name) => name.textContent);
  const click = async (name: string) => {
    const label = [...box.querySelectorAll('label')].find(
      (row) => row.textContent === name,
    )!;
    await act(async () =>
      (
        label.querySelector('[role=checkbox]') as unknown as HTMLElement
      ).click(),
    );
    await show();
  };

  await show();
  await click('Free');
  await act(
    () =>
      new Promise((resolve) =>
        setTimeout(resolve, ANSWER_SKELETON_DELAY_MS + 20),
      ),
  );
  assert.deepEqual(grayNames(), ['Low cost', 'Monday']);

  await click('Monday');
  assert.deepEqual(grayNames(), ['Low cost']);

  waiting = false;
  await show();
  waiting = true;
  await show();
  await act(
    () =>
      new Promise((resolve) =>
        setTimeout(resolve, ANSWER_SKELETON_DELAY_MS + 20),
      ),
  );
  assert.deepEqual(grayNames(), ['Free', 'Low cost', 'Monday']);

  act(() => root.unmount());
});
