import assert from 'node:assert/strict';
import test from 'node:test';

import { nextV2Params } from '../src/app/(app)/features/search/v2/v2-contract';
import { buildPinsUrl } from '../src/app/(app)/features/search/v2/v2-pins';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';

test('"search for the typed words" sends autocorrect=off on the list and the pins', () => {
  const page = new URLSearchParams('query=homless&autocorrect=off');
  for (const build of [buildV2Url, buildPinsUrl]) {
    assert.equal(
      new URL(build('http://api', page, 't', {})).searchParams.get(
        'autocorrect',
      ),
      'off',
    );
  }
  assert.match(v2CallString(page), /autocorrect=off/);
});

test('any other autocorrect value is not sent', () => {
  const page = new URLSearchParams('query=homless&autocorrect=yes');
  const url = new URL(buildV2Url('http://api', page, 't', {}));
  assert.equal(url.searchParams.get('autocorrect'), null);
});

test('a new query corrects spelling again', () => {
  const page = new URLSearchParams('query=homless&autocorrect=off');
  assert.equal(
    nextV2Params(page, { query: 'fod bank' }).get('autocorrect'),
    null,
  );
});
