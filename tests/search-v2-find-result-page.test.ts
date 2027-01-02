// Which page and card a map pin belongs to when its result is not on the shown page.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  cardShowing,
  findResultPage,
  serviceUrlOf,
} from '../src/app/(app)/features/search/v2/find-result-page';

const hit = (id: string) => ({ _id: id, _source: { id } });
const page = (...hits: ReturnType<typeof hit>[]) =>
  ({ search: { hits: { hits, total: { value: 99 } } } }) as never;

test('cardShowing finds a leader by id and a follower by its leader', () => {
  const lead = { _id: 'a', followers: [{ _id: 'b' }] } as never;
  assert.equal(cardShowing([lead], { id: 'a' }), 'a');
  assert.equal(cardShowing([lead], { id: 'b' }), 'a');
  assert.equal(cardShowing([lead], { id: 'z' }), null);
});

test('findResultPage returns the page and card, asking the pages in the order given', async () => {
  const asked: number[] = [];
  const found = await findResultPage({
    pin: { id: 'x' },
    pages: [3, 4, 5, 1],
    load: async (n) => {
      asked.push(n);
      return n === 4 ? page(hit('x')) : page(hit(`other-${n}`));
    },
    locale: 'en',
  });
  assert.equal(found?.page, 4);
  assert.equal(found?.cardId, 'x');
  assert.equal(found?.result._id, 'x');
  assert.equal(found?.index, 0);
  assert.deepEqual(asked, [3, 4, 5]);
});

test('findResultPage is null when no page has it, and a failed page does not stop the scan', async () => {
  const found = await findResultPage({
    pin: { id: 'x' },
    pages: [1, 2, 3],
    load: async (n) => (n === 1 ? undefined : page(hit(`o-${n}`))),
    locale: 'en',
  });
  assert.equal(found, null);
});

test('cardShowing finds the leader of a hidden follower by group key', () => {
  const lead = { _id: 'a', groupKey: 'g1', followers: [{ _id: 'b' }] } as never;
  assert.equal(cardShowing([lead], { id: 'hidden', groupKey: 'g1' }), 'a');
  assert.equal(cardShowing([lead], { id: 'hidden', groupKey: 'g2' }), null);
  assert.equal(cardShowing([lead], { id: 'hidden' }), null);
});

test('findResultPage opens the page of the leader when the pin is a hidden follower', async () => {
  const lead = {
    _id: 'lead',
    _source: { id: 'lead' },
    group_key: 'g1',
  };
  const found = await findResultPage({
    pin: { id: 'hidden', groupKey: 'g1' },
    pages: [2, 3],
    load: async (n) => (n === 3 ? page(lead as never) : page(hit(`o-${n}`))),
    locale: 'en',
  });
  assert.equal(found?.page, 3);
  assert.equal(found?.cardId, 'lead');
  assert.equal(found?.result._id, 'lead');
});

test('cardShowing finds a saved pin by its place when a publish gave the result a new id', () => {
  const lead = {
    _id: 'new-a',
    id: 'place-a',
    followers: [{ _id: 'new-b', id: 'place-b' }],
  } as never;
  const saved = (resourceId: string | null) => ({ id: 'old', resourceId });
  assert.equal(cardShowing([lead], saved('place-a')), 'new-a');
  assert.equal(cardShowing([lead], saved('place-b')), 'new-a');
  assert.equal(cardShowing([lead], saved('place-c')), null);
  assert.equal(
    cardShowing([{ _id: 'new-a', id: null } as never], saved(null)),
    null,
  );
});

test('serviceUrlOf: a pin with no card to scroll to opens its service page', () => {
  assert.equal(serviceUrlOf('en', 'abc-1'), '/en/search/abc-1');
  assert.equal(serviceUrlOf('es', 'a b'), '/es/search/a%20b');
  assert.equal(serviceUrlOf('en', null), null);
  assert.equal(serviceUrlOf('en', undefined), null);
});

test('useIsV2 tells whether the search runs on v2, before its data loads', () => {
  const s = readFileSync(
    'src/app/(app)/features/search/components/v2-results-bridge.tsx',
    'utf8',
  );
  assert.match(s, /<IsV2Context\.Provider value=\{active\}>/);
});
