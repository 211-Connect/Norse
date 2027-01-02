import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const APP = 'src/app/(app)/features/search/components/';
const read = (name: string) => readFileSync(APP + name, 'utf8');

test('the v2 list column is capped at 560px, wider on a tablet, and the map takes the rest', () => {
  const source = read('search-page-shell-v2.tsx');
  assert.match(source, /\[--list-width:min\(50%,560px\)\]/);
  assert.match(source, /lg:max-xl:\[--list-width:60%\]/);
  assert.match(source, /lg:w-\(--list-width\)/);
  assert.match(source, /lg:shrink-0/);
});

test('the v2 shell shows the filter column only on wide screens', () => {
  const shell = read('search-page-shell-v2.tsx');
  assert.match(shell, /\{wide && <FilterColumnV2 \/>\}/);
  const column = read('filter/filter-column-v2.tsx');
  assert.match(column, /hidden[^"]*min-\[1400px\]:block/);
  assert.match(column, /idPrefix="desktop"/);
});

test('the Filter button hides where the column shows', () => {
  assert.match(read('toolbar-filter-button.tsx'), /min-\[1400px\]:hidden/);
});

test('the v1 shell does not use the wide layout', () => {
  assert.doesNotMatch(read('search-page-shell.tsx'), /FilterColumnV2|560px/);
});
