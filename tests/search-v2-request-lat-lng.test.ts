import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { buildPinsUrl } from '@/app/(app)/features/search/v2/v2-pins';
import { buildV2Url } from '@/app/(app)/features/search/v2/v2-request';

const sent = (url: string) => new URL(url).searchParams;

const builders = {
  search: (query: string) =>
    sent(buildV2Url('http://api', new URLSearchParams(query), 't')),
  pins: (query: string) =>
    sent(buildPinsUrl('http://api', new URLSearchParams(query), 't')),
};

for (const [name, build] of Object.entries(builders)) {
  describe(`v2 ${name} request point`, () => {
    test('a page point goes to the API as lat and lng', () => {
      const url = build('query=food&coords=-122.3321,47.6062');
      assert.equal(url.get('lng'), '-122.3321');
      assert.equal(url.get('lat'), '47.6062');
      assert.equal(url.has('coords'), false);
    });

    test('no point, or an unusable one, sends neither', () => {
      for (const query of ['query=food', 'query=food&coords=999,999']) {
        const url = build(query);
        for (const key of ['lat', 'lng', 'coords']) {
          assert.equal(url.has(key), false, `${query} ${key}`);
        }
      }
    });
  });
}

for (const [name, build] of Object.entries(builders)) {
  describe(`v2 ${name} request names`, () => {
    test('old page names go to the API under the new names', () => {
      const url = build(
        'query=food&not_needed=N-FOD&passed_needs=N-HOU,N-FOD&crisis=declined',
      );
      assert.equal(url.get('not_needed'), 'N-FOD,N-HOU');
      assert.equal(url.get('crisis'), 'no');
      assert.equal(url.has('passed_needs'), false);
    });

    test('a URL without them gains neither', () => {
      const url = build('query=food');
      assert.equal(url.has('not_needed'), false);
      assert.equal(url.has('crisis'), false);
    });
  });
}
