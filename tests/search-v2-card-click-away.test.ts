import assert from 'node:assert/strict';
import test from 'node:test';

import { createStore, Provider } from 'jotai';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Window } from 'happy-dom';

import { useCloseOnClickAway } from '../src/app/(app)/features/search/hooks/useCloseOnClickAway';
import {
  closePinOpenedCardAtom,
  openCardFromPinAtom,
  openCardIdAtom,
  openPinPlaceAtom,
} from '../src/app/(app)/shared/store/map-link';

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

test('the pin click that opens a card does not close it, the next click does, mouse or keyboard', async () => {
  const win = new Window();
  Object.assign(globalThis, { window: win, document: win.document });
  win.document.body.innerHTML =
    '<div id="a"></div><div id="b"></div><div id="pin-a"></div><div id="pin-b"></div><div id="site-1"></div><div id="site-2"></div>';
  const store = createStore();
  const Card = ({ id }: { id: string }) => {
    useCloseOnClickAway(id);
    return null;
  };
  const root = createRoot(
    win.document.createElement('div') as unknown as Element,
  );
  flushSync(() =>
    root.render(
      createElement(
        Provider,
        { store },
        createElement(Card, { id: 'a' }),
        createElement(Card, { id: 'b' }),
      ),
    ),
  );
  for (const id of ['a', 'b']) {
    win.document
      .getElementById(`pin-${id}`)!
      .addEventListener('click', () =>
        flushSync(() => store.set(openCardIdAtom, id)),
      );
  }
  const sites: Record<string, [number, number]> = {
    'site-1': [-120.5, 46.6],
    'site-2': [-120.7, 46.5],
  };
  for (const [pin, place] of Object.entries(sites)) {
    win.document
      .getElementById(pin)!
      .addEventListener('click', () =>
        flushSync(() => store.set(openCardFromPinAtom, 'a', place)),
      );
  }
  const click = async (elementId: string) => {
    const target = win.document.getElementById(elementId)!;
    target.dispatchEvent(
      new win.PointerEvent('pointerdown', { bubbles: true }),
    );
    target.dispatchEvent(
      new win.MouseEvent('click', { bubbles: true, detail: 1 }),
    );
    await settle();
    return store.get(openCardIdAtom);
  };

  assert.equal(await click('pin-a'), 'a');
  assert.equal(await click('a'), 'a');
  assert.equal(await click('pin-a'), null);
  assert.equal(await click('pin-a'), 'a');
  assert.equal(await click('pin-b'), 'b');
  assert.equal(await click('b'), 'b');
  assert.equal(await click('pin-a'), 'a');
  store.set(openCardIdAtom, null);
  await settle();
  (
    win.document.getElementById('pin-b') as unknown as { click: () => void }
  ).click();
  await settle();
  assert.equal(store.get(openCardIdAtom), 'b');
  store.set(openCardIdAtom, null);
  await settle();
  assert.equal(await click('site-1'), 'a');
  assert.equal(await click('site-2'), 'a', 'another address keeps the card');
  assert.deepEqual(store.get(openPinPlaceAtom), sites['site-2']);
  assert.equal(await click('site-2'), null, 'the same pin closes it');
  root.unmount();
});

test('a move of the map closes only a card that a pin opened', () => {
  const store = createStore();
  store.set(openCardFromPinAtom, 'a', [-120.5, 46.6]);
  store.set(closePinOpenedCardAtom);
  assert.equal(store.get(openCardIdAtom), null);

  store.set(openCardIdAtom, 'a');
  assert.equal(store.get(openPinPlaceAtom), undefined);
  store.set(closePinOpenedCardAtom);
  assert.equal(store.get(openCardIdAtom), 'a');
});
