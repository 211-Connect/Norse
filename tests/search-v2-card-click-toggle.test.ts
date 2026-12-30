import assert from 'node:assert/strict';
import test from 'node:test';

import { createStore, Provider } from 'jotai';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { useCardClickToggle } from '../src/app/(app)/features/search/hooks/useCardClickToggle';
import { cardMoreAtom } from '../src/app/(app)/features/search/hooks/useCardOpen';
import { openCardIdAtom } from '../src/app/(app)/shared/store/map-link';

Object.assign(globalThis, {
  window: { getSelection: () => null },
  document: { documentElement: { scrollTop: 0 } },
});

function click(openBefore: string | null, onLink: boolean, hasMore = true) {
  const store = createStore();
  store.set(cardMoreAtom, { card: { description: hasMore } });
  store.set(openCardIdAtom, openBefore);
  let handle: ReturnType<typeof useCardClickToggle> | undefined;
  const Probe = () => {
    handle = useCardClickToggle('card');
    return null;
  };
  renderToStaticMarkup(
    createElement(Provider, { store }, createElement(Probe)),
  );
  const card = {
    contains: () => true,
    parentElement: null,
    getBoundingClientRect: () => ({ top: 0 }),
  };
  const target = { closest: () => (onLink ? {} : null) };
  handle!({ currentTarget: card, target } as never);
  return store.get(openCardIdAtom);
}

test('a click on the card body opens it, and a second click closes it', () => {
  assert.equal(click(null, false), 'card');
  assert.equal(click('card', false), null);
});

test('a click on a link or button in an open card leaves it open', () => {
  assert.equal(click('card', true), 'card');
});

test('a closed card with nothing more to show ignores a body click', () => {
  assert.equal(click(null, false, false), null);
});
