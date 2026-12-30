import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) =>
  readFileSync(`src/app/(app)/features/search/${path}`, 'utf8');

test('one place keys the tab pick on the raw search', () => {
  const source = read('v2/use-tabbed-results.ts');
  assert.match(source, /pickedNeedTab\(/);
  assert.doesNotMatch(source, /pick\.search ===/);
  assert.doesNotMatch(source, /urlSearch/);
});

test('the results list and the bridge do not pass the tabs through shared state', () => {
  for (const file of [
    'components/render-results-v2.tsx',
    'components/v2-results-bridge.tsx',
  ]) {
    assert.doesNotMatch(read(file), /needTabsAtom|pickedNeedTab/, file);
  }
});

test('the bridge builds the shared result list once per input, not once per render', () => {
  const source = read('v2/use-tabbed-results.ts');
  assert.match(source, /useMemo\(\s*\(\) =>[\s\S]*?listWithLoaded\(/);
  assert.equal(source.match(/listWithLoaded\(/g)?.length, 1);
  assert.doesNotMatch(source, /results: v2\s*\?\s*listWithLoaded/);
});
