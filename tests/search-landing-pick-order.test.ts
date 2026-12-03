import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { createPickGuard } from '../src/app/(app)/features/search/v2/single-pick';

const read = (path: string) => readFileSync(path, 'utf8');

test('one click: a second pick is ignored until the guard is released', () => {
  const guard = createPickGuard();
  assert.equal(guard.tryAcquire(), true);
  assert.equal(guard.tryAcquire(), false);
  assert.equal(guard.tryAcquire(), false);
  guard.release();
  assert.equal(guard.tryAcquire(), true);
});

test('one click: the lock expires so a stuck navigation cannot freeze the list', () => {
  let time = 1000;
  const guard = createPickGuard(() => time, 5000);
  assert.equal(guard.tryAcquire(), true);
  time += 4999;
  assert.equal(guard.tryAcquire(), false);
  time += 2;
  assert.equal(guard.tryAcquire(), true);
});

test('landing pick runs through the one-click guard', () => {
  const source = read(
    'src/app/(app)/features/search/components/search-landing.tsx',
  );
  const pick = source.slice(source.indexOf('const pick = '));
  assert.match(pick.slice(0, 200), /pickGuard\.tryAcquire\(\)/);
});

test('saved location row sits between the input and the suggestions', () => {
  const needBox = read('src/app/(app)/shared/components/search/need-box.tsx');
  const below = needBox.indexOf('{belowInput}');
  const list = needBox.indexOf('data-testid="search-need-suggestions"');
  assert.ok(below > 0 && list > below);
  const landing = read(
    'src/app/(app)/features/search/components/search-landing.tsx',
  );
  assert.match(landing, /belowInput=\{<LandingLocation \/>\}/);
  assert.match(landing, /\{compact && <LandingLocation \/>\}/);
});
