import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { showBottomBar } from '../src/app/(app)/features/search/v2/guide-rules';

const SRC = new URL('../src/app/(app)/', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, SRC), 'utf8');

test('the guide bottom bar hides while the person types in the place input', () => {
  const on = {
    waiting: false,
    showBar: true,
    isPending: false,
    placeSaving: false,
  };
  assert.equal(showBottomBar(on), true);
  assert.equal(showBottomBar({ ...on, typingPlace: false }), true);
  assert.equal(showBottomBar({ ...on, typingPlace: true }), false);
});

test('the results-page place input opens its list below the input', () => {
  const box = read('shared/components/search/search-inline-box.tsx');
  assert.match(box, /<LocationSearchBar[\s\S]*?anchorList="input"/);
});

test('place and search inputs use 16px text on phones so iOS does not zoom', () => {
  assert.match(
    read('shared/components/ui/autocomplete/autocomplete.tsx'),
    /max-md:text-base/,
  );
  assert.match(
    read('shared/components/search/location-search-bar.tsx'),
    /max-md:text-base/,
  );
});
