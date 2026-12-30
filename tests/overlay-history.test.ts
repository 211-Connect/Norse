import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  dropOverlayEntry,
  historyFromOverlay,
} from '../src/app/(app)/shared/lib/overlay-history';

function fakeHistory(state: object) {
  const history = {
    state,
    backs: 0,
    back() {
      this.backs += 1;
    },
    replaceState(next: object) {
      this.state = next;
    },
  };
  Object.assign(globalThis, { window: { history } });
  return history;
}

test('closing a popup drops its history entry', () => {
  const history = fakeHistory({ __overlayEntry: true });
  dropOverlayEntry();
  assert.equal(history.backs, 1);
});

test('a navigation from a popup replaces its entry, and closing then keeps the navigation', () => {
  const history = fakeHistory({ __overlayEntry: true });
  assert.equal(historyFromOverlay(), 'replace');
  dropOverlayEntry();
  assert.equal(history.backs, 0);
});

test('a second navigation before the first lands replaces too', () => {
  fakeHistory({ __overlayEntry: true });
  historyFromOverlay();
  assert.equal(historyFromOverlay(), 'replace');
});

test('a navigation with no popup open keeps the history mode asked for', () => {
  fakeHistory({});
  assert.equal(historyFromOverlay(), 'push');
  assert.equal(historyFromOverlay('replace'), 'replace');
});
