import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import * as pinPages from '../src/app/(app)/features/search/v2/find-result-page';

const hook = readFileSync(
  'src/app/(app)/features/search/hooks/usePinPageRequest.ts',
  'utf8',
);
const pages = (currentPage: number, laterPages: boolean) =>
  pinPages.unloadedPages?.({ currentPage, loaded: 0, last: 4, laterPages });

test('a list that cannot grow searches only the pages above it for a pin', () => {
  assert.deepEqual(pages(1, false), []);
  assert.deepEqual(pages(2, false), [1]);
  assert.deepEqual(pages(2, true), [3, 4, 1]);
});

test('a pin with no reachable page on an incomplete list shows Load more', () => {
  assert.match(hook, /find\(requestedId, groupKey, !partial\)/);
  assert.match(hook, /if \(partial\) scrollToResult\(LOAD_MORE_ID/);
});
