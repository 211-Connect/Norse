import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { addChosenDistance } from '../src/app/(app)/features/search/utils/area-settings';
import type { V2Question } from '../src/app/(app)/features/search/v2/v2-contract';
import {
  answeredNeedQuestionOf,
  dropNeedFromTrail,
  needsNoMatchText,
} from '../src/app/(app)/features/search/v2/v2-contract';
import { needLabelsOf } from '../src/app/(app)/features/search/v2/v2-results';

const SRC = new URL('../src/app/(app)/features/', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, SRC), 'utf8');

test('refine Continue sits above the phone bottom bar', () => {
  const source = read('search/components/search-follow-up.tsx');
  const footer = source.slice(
    source.indexOf(
      'className',
      source.lastIndexOf('<div', source.indexOf('data-testid="refine-footer"')),
    ),
  );
  const classes = footer.slice(0, footer.indexOf('data-testid'));
  assert.match(
    classes,
    /bottom-\[calc\(max\(1rem,env\(safe-area-inset-bottom\)\)\+4\.5rem\+var\(--jump-to-top-room,0px\)\)\]/,
  );
  assert.match(classes, /lg:bottom-\[var\(--jump-to-top-room,0px\)\]/);
});

test('a v2 card with its own distance line hides the address distance', () => {
  const renderer = read('search/components/card-layout-renderer.tsx');
  assert.match(renderer, /distance=\{distanceFor\(item\.componentId\)\}/);
  assert.match(renderer, /\? undefined\s*: distance;/);
  const card = read('search/components/search-card-components/address.tsx');
  assert.match(card, /searchDistance=\{distance\}/);
  const address = read('resource/components/resource-components/address.tsx');
  assert.match(address, /!searchDistance && distance/);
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

test('the request carries the radius the control shows: URL first, then the chosen one', () => {
  const point = (qs: string, chosen: string) => {
    const params = new URLSearchParams(qs);
    addChosenDistance(params, chosen);
    return params.get('distance');
  };
  assert.equal(point('query=food&coords=1,2', '25'), '25');
  assert.equal(point('query=food&coords=1,2&distance=5', '25'), '5');
  assert.equal(point('query=food&coords=1,2', '0'), null);
  assert.equal(point('query=food&coords=1,2', ''), null);
  assert.equal(point('query=food', '25'), null);
  assert.equal(point('query=food&coords=1,2&region=R-1', '25'), null);
});

const needQuestion = (id: string) =>
  ({
    id,
    options: [{ label: 'Food', parameter: 'needs', value: 'N-FOD-01' }],
  }) as unknown as V2Question;

test('need labels also come from the question the person already answered', () => {
  const answered = needQuestion('q1');
  const labels = needLabelsOf(undefined, answered);
  assert.equal(labels.get('N-FOD-01'), 'Food');
  const response = { clarification: { questions: [answered] } } as never;
  assert.equal(answeredNeedQuestionOf(response, ['N-FOD-01']), answered);
  assert.equal(answeredNeedQuestionOf(response, ['N-XX-99']), undefined);
  assert.equal(answeredNeedQuestionOf(undefined, ['N-FOD-01']), undefined);
});

test('the no-match line names only needs with a label, never a raw code', () => {
  const labels = new Map([['N-FOD-01', 'Food']]);
  assert.equal(needsNoMatchText(['N-FOD-01'], labels), 'for Food');
  assert.equal(needsNoMatchText(['N-FOD-01', 'N-XX-99'], labels), 'for Food');
  assert.equal(needsNoMatchText(['N-XX-99'], labels), 'for your answers');
});
