import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  cardFromParams,
  isMapShown,
  urlWithViewState,
  viewFromParams,
} from '../src/app/(app)/features/search/v2/url-view-state';
import { nextV2Params } from '../src/app/(app)/features/search/v2/v2-contract';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';

const params = (query: string) => new URLSearchParams(query);

test('a phone shows the list, not the map, while the danger question or the crisis card shows', () => {
  const chosen = { view: 'map', hasResults: true } as const;
  assert.equal(
    isMapShown({ ...chosen, wide: false, crisisShown: true }),
    false,
  );
  assert.equal(
    isMapShown({ ...chosen, wide: false, crisisShown: false }),
    true,
  );
  assert.equal(isMapShown({ ...chosen, wide: true, crisisShown: true }), true);
  assert.equal(
    isMapShown({
      view: 'map',
      hasResults: false,
      wide: false,
      crisisShown: false,
    }),
    false,
  );
  assert.equal(
    isMapShown({
      view: 'list',
      hasResults: true,
      wide: true,
      crisisShown: false,
    }),
    false,
  );
});

test('view reads map only, everything else is list', () => {
  assert.equal(viewFromParams(params('query=food&view=map')), 'map');
  assert.equal(viewFromParams(params('query=food&view=list')), 'list');
  assert.equal(viewFromParams(params('query=food')), 'list');
  assert.equal(viewFromParams(params('view=MAP%3Cx')), 'list');
});

test('card reads a plain id and ignores junk', () => {
  assert.equal(cardFromParams(params('card=abc123')), 'abc123');
  assert.equal(cardFromParams(params('card=')), null);
  assert.equal(cardFromParams(params('query=food')), null);
  assert.equal(cardFromParams(params('card=a%20b%3Cscript%3E')), null);
});

test('urlWithViewState writes view=map and card, drops them when default', () => {
  assert.equal(
    urlWithViewState('?query=food', { view: 'map', card: 'c1' }),
    '?query=food&view=map&card=c1',
  );
  assert.equal(
    urlWithViewState('?query=food&view=map&card=c1', {
      view: 'list',
      card: null,
    }),
    '?query=food',
  );
});

test('urlWithViewState keeps card when card is not given', () => {
  assert.equal(
    urlWithViewState('?query=food&card=c1', { view: 'map' }),
    '?query=food&card=c1&view=map',
  );
});

test('view and card never reach the API call string', () => {
  const base = params('query=food&location=Seattle');
  const withState = params('query=food&location=Seattle&view=map&card=c1');
  assert.equal(v2CallString(withState), v2CallString(base));
});

test('a new search action keeps view and drops card', () => {
  const next = nextV2Params(params('query=food&view=map&card=c1&page=2'), {
    sort: 'distance',
  });
  assert.equal(next.get('view'), 'map');
  assert.equal(next.get('card'), null);
  assert.equal(next.get('page'), null);
});
