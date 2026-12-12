import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) =>
  readFileSync(`src/app/(app)/features/search/${path}`, 'utf8');

test('the results page and the bridge key the tab pick on the same raw search', () => {
  for (const file of [
    'components/render-results-v2.tsx',
    'components/v2-results-bridge.tsx',
  ]) {
    const source = read(file);
    assert.match(source, /pickedNeedTab\(/, file);
    assert.doesNotMatch(source, /pick\.search ===/, file);
    assert.doesNotMatch(source, /urlSearch/, file);
  }
});
