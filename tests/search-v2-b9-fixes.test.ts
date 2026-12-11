import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { dropNeedFromTrail } from '../src/app/(app)/features/search/v2/v2-contract';

const SRC = new URL('../src/app/(app)/features/', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, SRC), 'utf8');

test('refine Continue sits above the phone bottom bar', () => {
  const source = read('search/components/search-follow-up.tsx');
  const button = source.slice(
    source.indexOf(
      'className',
      source.lastIndexOf(
        '<Button',
        source.indexOf('data-testid="refine-continue"'),
      ),
    ),
  );
  const classes = button.slice(0, button.indexOf('data-testid'));
  assert.match(
    classes,
    /bottom-\[calc\(max\(1rem,env\(safe-area-inset-bottom\)\)\+4\.5rem\)\]/,
  );
  assert.match(classes, /md:bottom-0/);
});

test('a v2 card with its own distance line hides the address distance', () => {
  const renderer = read('search/components/card-layout-renderer.tsx');
  assert.match(renderer, /hideDistance=\{Boolean\(distance\)\}/);
  const card = read('search/components/search-card-components/address.tsx');
  assert.match(card, /showDistance=\{!hideDistance\}/);
  const address = read('resource/components/resource-components/address.tsx');
  assert.match(address, /showDistance = true/);
  assert.match(address, /showDistance && distance/);
});

test('removing a need chip also removes it from the answer trail', () => {
  const trail = [
    { query: 'food', params: 'query=food&needs=BD-1,BD-2&asked=q1' },
    { query: 'food', params: 'query=food&needs=BD-2&asked=q1' },
    { query: 'food', params: 'query=food&asked=q1' },
  ];
  const next = dropNeedFromTrail(trail, 'BD-2');
  assert.deepEqual(
    next.map((entry) => entry.params),
    [
      'query=food&needs=BD-1&asked=q1',
      'query=food&asked=q1',
      'query=food&asked=q1',
    ],
  );
});
