import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  ANSWER_SKELETON_DELAY_MS,
  showsWaitSkeleton,
} from '../src/app/(app)/features/search/v2/results-loading';

const APP = 'src/app/(app)/features/search/';
const read = (path: string) => readFileSync(path, 'utf8');
const locale = (lng: string) =>
  JSON.parse(read(`public/locales/${lng}/common.json`));

test('the skeleton waits 300 ms before it shows', () => {
  assert.equal(ANSWER_SKELETON_DELAY_MS, 300);
  assert.equal(showsWaitSkeleton(true, 0), false);
  assert.equal(showsWaitSkeleton(true, 299), false);
  assert.equal(showsWaitSkeleton(true, 300), true);
  assert.equal(showsWaitSkeleton(false, 1000), false);
});

test('the title is translated in English and Spanish', () => {
  assert.equal(locale('en').v2_improving_results, 'Improving your results');
  assert.equal(locale('es').v2_improving_results, 'Mejorando sus resultados');
  assert.match(
    read(`${APP}components/question-skeleton.tsx`),
    /t\('v2_improving_results', 'Improving your results'\)/,
  );
});

test('the question skeleton is busy, polite and keeps the question height', () => {
  const source = read(`${APP}components/question-skeleton.tsx`);
  assert.match(source, /aria-busy="true"/);
  assert.match(source, /aria-live="polite"/);
  assert.match(source, /minHeight: height/);
  assert.match(source, /motion-safe:animate-spin/);
});

test('the answered question is never greyed', () => {
  assert.doesNotMatch(
    read(`${APP}components/search-follow-up.tsx`),
    /opacity-70/,
  );
});

test('the results skeleton is busy and reuses the card skeleton', () => {
  const source = read(`${APP}components/results-skeleton.tsx`);
  assert.match(source, /aria-busy="true"/);
  assert.match(source, /Skeleton/);
});

test('both v2 components wait on the delayed skeleton', () => {
  const results = read(`${APP}components/render-results-v2.tsx`);
  assert.match(results, /useWaitSkeleton\(\s*!failed && !pending/);
  assert.match(results, /pending \|\| staleSkeleton/);
  const question = read(`${APP}components/search-follow-up.tsx`);
  assert.match(question, /useWaitSkeleton\(/);
  assert.match(question, /<QuestionSkeleton improving/);
});
