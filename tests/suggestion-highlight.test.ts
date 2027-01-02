import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, test } from 'node:test';

import { Window } from 'happy-dom';

import type { AutocompleteOption } from '../src/app/(app)/shared/components/ui/autocomplete/types';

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

let options: AutocompleteOption[] = [];
let groupsWithMore: string[] = [];

replace('next/font/google', { Open_Sans: () => ({ variable: '' }) });
replace('react-i18next', {
  useTranslation: () => ({ t: (key: string) => key }),
});
replace('../src/app/(app)/shared/hooks/use-breakpoint', {
  useBreakpoint: () => true,
});
replace('../src/app/(app)/shared/hooks/use-app-config', {
  useAppConfig: () => ({ brand: { theme: { borderRadius: '4px' } } }),
});
replace('../src/app/(app)/shared/components/search/search-bar', {
  useSearchBarOptions: (
    _value: string,
    { maxPerNamedGroup }: { maxPerNamedGroup: (group: string) => number },
  ) => {
    const isOpen = groupsWithMore.some((group) => maxPerNamedGroup(group) > 3);
    return {
      options: isOpen ? options : options.slice(0, 3),
      isLoading: false,
      groupsWithMore: isOpen ? [] : groupsWithMore,
    };
  },
});

const win = new Window({ url: 'https://tenant.test/' });
Object.assign(globalThis, {
  window: win,
  document: win.document,
  HTMLElement: win.HTMLElement,
  Element: win.Element,
  Node: win.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});

const { act, createElement, useState } = load(
  'react',
) as typeof import('react');
const { createRoot } = load(
  'react-dom/client',
) as typeof import('react-dom/client');
const { useAutocomplete } = load(
  '../src/app/(app)/shared/components/ui/autocomplete/use-autocomplete',
) as typeof import('../src/app/(app)/shared/components/ui/autocomplete/use-autocomplete');
const { useNeedSuggestions } = load(
  '../src/app/(app)/shared/components/search/use-need-suggestions',
) as typeof import('../src/app/(app)/shared/components/search/use-need-suggestions');

const topic = (value: string): AutocompleteOption => ({
  value,
  query: `code-of-${value}`,
  queryType: 'taxonomy',
  group: 'Topics',
});
const PANTRIES = topic('Food Pantries');
const STAMPS = topic('Food Stamps');
const BANKS = topic('Food Banks');
const MEALS = topic('Meals');

let picked: (string | undefined)[] = [];
let submits = 0;
let mounted = true;
let unmount = () => {};

afterEach(() => {
  unmount();
  picked = [];
  submits = 0;
  mounted = true;
  groupsWithMore = [];
});

async function render(component: () => React.ReactNode) {
  const box = win.document.createElement('div');
  win.document.body.append(box);
  const root = createRoot(box as unknown as HTMLElement);
  const show = () => act(async () => root.render(createElement(component)));
  unmount = () => {
    act(() => root.unmount());
    box.remove();
  };
  await show();
  return show;
}

const press = (key: string) =>
  act(async () => {
    win.document.querySelector('[data-box]')!.dispatchEvent(
      new win.KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
      }),
    );
  });

const highlighted = () =>
  win.document.querySelector('[aria-selected=true]')?.textContent ?? null;

let typeInV2: (text: string) => void = () => {};

function V2Box() {
  const [value, setValue] = useState('foo');
  typeInV2 = setValue;
  const { comboboxProps, list } = useNeedSuggestions({
    inputId: 'box',
    value,
    onChange: setValue,
    onPick: (option) => picked.push(option.value),
    mounted,
  });
  return createElement(
    'form',
    {
      onSubmit: (event: Event) => {
        event.preventDefault();
        submits += 1;
      },
    } as object,
    createElement('textarea', {
      ...comboboxProps,
      'data-box': '',
      value,
      readOnly: true,
    } as object),
    list,
  );
}

function ClassicBox() {
  const { inputHandlers, inputText } = useAutocomplete({
    options,
    value: 'foo',
    defaultOpen: true,
    onCommit: (_text, option) => picked.push(option?.value),
  });
  return createElement('input', {
    ...inputHandlers,
    'data-box': '',
    value: inputText,
  } as object);
}

test('v2 box: Enter picks the highlighted option after new options moved it', async () => {
  options = [PANTRIES, STAMPS];
  const show = await render(V2Box);
  await press('ArrowDown');
  assert.equal(highlighted(), 'Food Pantries');

  options = [BANKS, PANTRIES, STAMPS];
  await show();
  assert.equal(highlighted(), 'Food Pantries');
  await press('Enter');
  assert.deepEqual(picked, ['Food Pantries']);
});

test('v2 box: Enter searches the text when the highlighted option is gone', async () => {
  options = [PANTRIES, STAMPS];
  const show = await render(V2Box);
  await press('ArrowDown');

  options = [BANKS, STAMPS];
  await show();
  assert.equal(highlighted(), null);
  await press('Enter');
  assert.deepEqual(picked, []);
  assert.equal(submits, 1);
});

test('v2 box: typing on after a highlight searches the typed text', async () => {
  options = [PANTRIES, STAMPS];
  await render(V2Box);
  await press('ArrowDown');
  await act(async () => typeInV2('food bank'));
  assert.equal(highlighted(), null);
  await press('Enter');
  assert.deepEqual(picked, []);
  assert.equal(submits, 1);
});

test('v2 box: a hidden list has no highlight, so Enter searches the text', async () => {
  options = [PANTRIES, STAMPS];
  const show = await render(V2Box);
  await press('ArrowDown');
  mounted = false;
  await show();
  await press('Enter');
  assert.deepEqual(picked, []);
  assert.equal(submits, 1);
});

test('v2 box: ArrowDown passes two equal rows', async () => {
  options = [PANTRIES, { ...PANTRIES }, STAMPS];
  await render(V2Box);
  for (let i = 0; i < 3; i += 1) await press('ArrowDown');
  assert.equal(highlighted(), 'Food Stamps');
});

test('v2 box: "Show more" passes the highlight to the first option it shows', async () => {
  options = [PANTRIES, STAMPS, BANKS, MEALS];
  groupsWithMore = ['Topics'];
  await render(V2Box);
  await press('ArrowUp');
  assert.equal(highlighted(), 'autocomplete.show_more');
  await press('Enter');
  assert.equal(highlighted(), 'Meals');
});

test('classic box: Enter picks the option in the field after new options moved it', async () => {
  options = [PANTRIES, STAMPS];
  const show = await render(ClassicBox);
  await press('ArrowDown');

  options = [BANKS, PANTRIES, STAMPS];
  await show();
  await press('Enter');
  assert.deepEqual(picked, ['Food Pantries']);
});

test('classic box: Enter picks the option in the field after it left the list', async () => {
  options = [PANTRIES, STAMPS];
  const show = await render(ClassicBox);
  await press('ArrowDown');

  options = [BANKS, STAMPS];
  await show();
  await press('Enter');
  assert.deepEqual(picked, ['Food Pantries']);
});
