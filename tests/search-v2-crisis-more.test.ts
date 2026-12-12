import assert from 'node:assert/strict';
import { test } from 'node:test';

import { crisisMoreResults } from '../src/app/(app)/features/search/v2/v2-results';

const hit = (id: string, name: string) => ({
  _id: id,
  _source: { service: { name }, phone: '988' },
});

test('crisis_more hits become result cards in rank order', () => {
  const data = {
    crisis_more: [hit('m1', 'Lifeline'), hit('m2', 'Text line')],
  } as any;
  const cards = crisisMoreResults(data);
  assert.deepEqual(
    cards.map((c) => [c._id, c.serviceName]),
    [
      ['m1', 'Lifeline'],
      ['m2', 'Text line'],
    ],
  );
});

test('no crisis_more field, an empty list or a null response give no cards', () => {
  assert.deepEqual(crisisMoreResults({} as any), []);
  assert.deepEqual(crisisMoreResults({ crisis_more: [] } as any), []);
  assert.deepEqual(crisisMoreResults(undefined), []);
  assert.deepEqual(crisisMoreResults({ crisis_more: 'x' } as any), []);
});

test('a line already in the pins is not offered again', () => {
  const data = { crisis_more: [hit('m1', 'A'), hit('m2', 'B')] } as any;
  assert.deepEqual(
    crisisMoreResults(data, 'en', ['m1']).map((c) => c._id),
    ['m2'],
  );
});
