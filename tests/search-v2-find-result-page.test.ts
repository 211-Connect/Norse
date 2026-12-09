// Which page and card a map pin belongs to when its result is not on the shown page.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  cardShowing,
  findResultPage,
} from '../src/app/(app)/features/search/v2/find-result-page';

const hit = (id: string) => ({ _id: id, _source: { id } });
const page = (...hits: ReturnType<typeof hit>[]) =>
  ({ search: { hits: { hits, total: { value: 99 } } } }) as never;

test('cardShowing finds a leader by id and a follower by its leader', () => {
  const lead = { _id: 'a', followers: [{ _id: 'b' }] } as never;
  assert.equal(cardShowing([lead], 'a'), 'a');
  assert.equal(cardShowing([lead], 'b'), 'a');
  assert.equal(cardShowing([lead], 'z'), null);
});

test('findResultPage returns the page and card and skips the current page', async () => {
  const asked: number[] = [];
  const found = await findResultPage({
    pinId: 'x',
    pages: [1, 2, 3, 4, 5],
    skip: 2,
    load: async (n) => {
      asked.push(n);
      return n === 4 ? page(hit('x')) : page(hit(`other-${n}`));
    },
    locale: 'en',
  });
  assert.deepEqual(found, { page: 4, cardId: 'x' });
  assert.ok(!asked.includes(2));
  assert.ok(!asked.includes(5));
});

test('findResultPage is null when no page has it, and a failed page does not stop the scan', async () => {
  const found = await findResultPage({
    pinId: 'x',
    pages: [1, 2, 3],
    skip: 9,
    load: async (n) => (n === 1 ? undefined : page(hit(`o-${n}`))),
    locale: 'en',
  });
  assert.equal(found, null);
});
