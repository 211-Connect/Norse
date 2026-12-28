import assert from 'node:assert/strict';
import test from 'node:test';

import { createStore } from 'jotai';

import { countCardOpenAtom } from '../src/app/(app)/features/search/hooks/useCountCardOpen';

function counter() {
  const store = createStore();
  const counted: string[] = [];
  const see = (cardId: string, isOpen: boolean) =>
    store.set(countCardOpenAtom, {
      cardId,
      isOpen,
      count: () => counted.push(cardId),
    });
  return { see, counted };
}

test('each opening counts once, and a closed card counts nothing', () => {
  const { see, counted } = counter();
  see('a', false);
  see('a', true);
  see('a', false);
  see('a', true);
  assert.deepEqual(counted, ['a', 'a']);
});

test('a card that is drawn again while it is open does not count again', () => {
  const { see, counted } = counter();
  see('a', true);
  see('a', true);
  assert.deepEqual(counted, ['a']);
});

test('opening another card counts it, in either order of the two updates', () => {
  const { see, counted } = counter();
  see('a', true);
  see('b', true);
  see('a', false);
  see('b', true);
  see('a', true);
  assert.deepEqual(counted, ['a', 'b', 'a']);
});
