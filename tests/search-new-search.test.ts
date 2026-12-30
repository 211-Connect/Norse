import assert from 'node:assert/strict';
import { test } from 'node:test';

import { suggestionPickChanges } from '../src/app/(app)/features/search/v2/landing';
import { newSearchChanges } from '../src/app/(app)/features/search/v2/search-params-table';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';
import { nextV2Params } from '../src/app/(app)/features/search/v2/v2-contract';

const PLACE =
  'location=Seattle%2C+WA&coords=-122.33%2C47.6&distance=10&region=county%3A53033&radius_match=covering&geo_type=point&unlocated=true';
const ONE_SEARCH =
  'query_label=Food&query_type=taxonomy&taxonomy=BD-1800.2000&organization_id=org-1&organization_name=Food+Bank&age=30&sort=name&filters%5Bfees%5D%5B0%5D=Free&needs=N-FOD&urgency=U-3';
const TRACKING = 'utm_source=flyer&pdid=7';
const current = new URLSearchParams(
  `query=BD-1800.2000&${ONE_SEARCH}&${PLACE}&${TRACKING}`,
);
const kept = new URLSearchParams(`${PLACE}&${TRACKING}`);

test('a picked suggestion does not keep the old topic of the address', () => {
  const link = new URLSearchParams('taxonomy=BD-1800.2000');
  const next = nextV2Params(
    link,
    suggestionPickChanges({ value: 'Diapers' }, link),
  );
  assert.equal(v2CallString(next), 'query=Diapers');
});

test('a pick starts a new search: place and tracking stay, the rest goes', () => {
  const next = nextV2Params(
    current,
    suggestionPickChanges({ value: 'Diapers' }, current),
  );
  assert.deepEqual(
    [...next.entries()].sort(),
    [...kept.entries(), ['query', 'Diapers']].sort(),
  );
});

test('picking the same words again still drops the old topic', () => {
  const before = new URLSearchParams('query=Diapers&taxonomy=BD-1800.2000');
  const next = nextV2Params(
    before,
    suggestionPickChanges({ value: 'Diapers' }, before),
  );
  assert.equal(next.toString(), 'query=Diapers');
});

test('a taxonomy pick keeps only its own topic', () => {
  const next = nextV2Params(
    current,
    suggestionPickChanges(
      {
        value: 'Diapers',
        query: 'BM-3000.1500',
        queryType: 'taxonomy',
      },
      current,
    ),
  );
  assert.equal(next.get('query'), 'BM-3000.1500');
  assert.equal(next.get('query_type'), 'taxonomy');
  assert.equal(next.get('query_label'), 'Diapers');
  assert.equal(next.get('taxonomy'), null);
  assert.equal(next.get('location'), 'Seattle, WA');
});

test('typed words on the search page drop the old topic and organization', () => {
  const next = nextV2Params(
    current,
    newSearchChanges(current, { query: 'rent' }),
  );
  assert.equal(next.get('taxonomy'), null);
  assert.equal(next.get('organization_id'), null);
  assert.equal(next.get('location'), 'Seattle, WA');
});

test('a new search starts a new answer trail, also with no answer in the address', () => {
  const fresh = new URLSearchParams();
  assert.equal(newSearchChanges(fresh, { query: 'rent' }).asked, null);
  assert.equal(suggestionPickChanges({ value: 'rent' }, fresh).asked, null);
});
