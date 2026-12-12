import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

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
  assert.equal(answeredNeedQuestionOf(response, ['q1']), answered);
  assert.equal(answeredNeedQuestionOf(response, ['q2']), undefined);
  assert.equal(answeredNeedQuestionOf(undefined, ['q1']), undefined);
});

test('the no-match line names only needs with a label, never a raw code', () => {
  const labels = new Map([['N-FOD-01', 'Food']]);
  assert.equal(needsNoMatchText(['N-FOD-01'], labels), 'for Food');
  assert.equal(needsNoMatchText(['N-FOD-01', 'N-XX-99'], labels), 'for Food');
  assert.equal(needsNoMatchText(['N-XX-99'], labels), 'for your answers');
});
