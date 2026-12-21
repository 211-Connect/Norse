import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildPinsUrl } from '../src/app/(app)/features/search/v2/v2-pins';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';

const BAD =
  'query=food&needs=NOPE&not_needed=N-HOU,junk&passed_needs=x&unanswered=N-FOO-01,%3Cb%3E';

for (const [name, build] of [
  ['search', buildV2Url],
  ['pins', buildPinsUrl],
] as const) {
  test(`${name}: bad need codes from a link are dropped, good ones stay`, () => {
    const sent = new URL(
      build('https://api.test', new URLSearchParams(BAD), 'tenant-a'),
    ).searchParams;
    assert.equal(sent.has('needs'), false);
    assert.equal(sent.has('passed_needs'), false);
    assert.equal(sent.get('not_needed'), 'N-HOU');
    assert.equal(sent.get('unanswered'), 'N-FOO-01');
    assert.equal(sent.get('query'), 'food');
  });
}
