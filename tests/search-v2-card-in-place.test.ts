import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  scrolledAway,
  visibleShare,
} from '../src/app/(app)/features/search/utils/card-in-view';

const dir = 'src/app/(app)/features/search/components';
const read = (f: string) => readFileSync(`${dir}/${f}`, 'utf8');

const view = { top: 100, bottom: 900 };

test('a small scroll leaves a card in view', () => {
  assert.equal(scrolledAway({ top: 60, bottom: 460 }, view), false);
});

test('a card taller than the screen stays open while it is read', () => {
  assert.equal(scrolledAway({ top: -500, bottom: 900 }, view), false);
  assert.equal(scrolledAway({ top: -900, bottom: 500 }, view), false);
});

test('a card scrolled past, above or below, is away', () => {
  assert.equal(scrolledAway({ top: -600, bottom: 180 }, view), true);
  assert.equal(scrolledAway({ top: 850, bottom: 1400 }, view), true);
});

test('the share of a short card is of the card, of a tall card of the screen', () => {
  assert.equal(visibleShare({ top: 0, bottom: 200 }, view), 0.5);
  assert.equal(visibleShare({ top: -1000, bottom: 2000 }, view), 1);
  assert.equal(visibleShare({ top: 0, bottom: 0 }, view), 0);
});

test('compact See more is a disclosure button; full cards keep the link', () => {
  const s = read('search-card-components/action-buttons.tsx');
  assert.match(s, /CardOpenButton/);
  const button = read('search-card-components/card-open-button.tsx');
  assert.match(button, /aria-expanded=\{isOpen\}/);
  assert.match(button, /aria-controls/);
});

test('an open card keeps a link to the full page', () => {
  assert.match(read('card-details.tsx'), /<DetailsLink/);
});
