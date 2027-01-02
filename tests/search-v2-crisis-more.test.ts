import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ALL_RESULTS_TAB,
  needTabsOf,
  shownTotalOf,
  type V2Hit,
  type V2Response,
} from '../src/app/(app)/features/search/v2/v2-contract';
import {
  crisisFirst,
  crisisLinesOf,
  v2Results,
} from '../src/app/(app)/features/search/v2/v2-results';

const hit = (id: string, over: Partial<V2Hit> = {}): V2Hit => ({
  _id: id,
  _source: { service_id: `service-${id}`, service: { name: id } },
  ...over,
});
const pin = (id: string) => hit(id, { crisis_pin: true });
const answer = (hits: V2Hit[], more: unknown, total = hits.length) =>
  ({ search: { hits: { total, hits } }, crisis_more: more }) as V2Response;
const pageOf = (data: V2Response, loaded: V2Hit[] = []) => {
  const { results } = v2Results(data, [])!;
  const later = v2Results(answer(loaded, undefined), [])!.results;
  const crisis = crisisLinesOf(data, results);
  return { crisis, shown: crisisFirst([...results, ...later], crisis) };
};
const ids = (cards: { _id: string }[]) => cards.map(({ _id }) => _id);

test('a picked topic whose lines are all in the list shows 6 services, not 9', () => {
  const list = [pin('a'), pin('b'), pin('c'), hit('d'), hit('e'), hit('f')];
  const data = answer(
    list,
    ['f', 'd', 'e'].map((id) => hit(id, { in_results: true })),
  );
  const { crisis, shown } = pageOf(data);
  assert.deepEqual(ids(shown), ['a', 'b', 'c', 'f', 'd', 'e']);
  assert.equal(crisis.pinned, 3);
  assert.equal(shownTotalOf(data), 6);
});

test('the total counts a line outside the list, and a line on a later page once', () => {
  const data = answer(
    [pin('a'), hit('b')],
    [hit('x', { in_results: false }), hit('y', { in_results: true })],
    3,
  );
  assert.equal(shownTotalOf(data), 4);
  assert.deepEqual(ids(pageOf(data).shown), ['a', 'x', 'y', 'b']);
  assert.deepEqual(ids(pageOf(data, [hit('y')]).shown), ['a', 'x', 'y', 'b']);
});

test('another location of a listed service is the same service, and its card keeps its locations', () => {
  const place = (id: string, over: Partial<V2Hit> = {}) =>
    hit(id, { _source: { service_id: 's' }, group_key: 'g', ...over });
  const data = answer(
    [pin('a'), place('s1'), place('s2', { folded: true })],
    [place('s3', { in_results: true })],
  );
  const { shown } = pageOf(data);
  assert.deepEqual(ids(shown), ['a', 's1']);
  assert.deepEqual(ids(shown[1].followers!), ['s2']);
});

// A person in a crisis must read each service once, also when the API sends a
// pinned service again among the extra crisis lines.
test('a pinned service that comes again as an extra line stands once', () => {
  const data = answer(
    [pin('a'), hit('b')],
    [hit('a2', { _source: { service_id: 'service-a' }, in_results: true })],
  );
  assert.deepEqual(ids(pageOf(data).shown), ['a', 'b']);
});

test('no crisis pins, no crisis_more or no answer: the list stays as it is', () => {
  const list = [hit('a'), hit('b')];
  assert.deepEqual(ids(pageOf(answer(list, [hit('x')])).shown), ['a', 'b']);
  assert.deepEqual(ids(pageOf(answer(list, undefined)).shown), ['a', 'b']);
  assert.deepEqual(ids(pageOf(answer([pin('a')], 'x')).shown), ['a']);
  assert.deepEqual(crisisLinesOf(undefined, []).lines, []);
});

test('an API that does not send in_results yet: the total stays as it is today', () => {
  assert.equal(shownTotalOf(answer([pin('a')], [hit('x')])), 1);
});

test('a need tab counts the crisis lines that stand in it', () => {
  const hits = [{ matched_needs: ['N-FOD'] }, { matched_needs: [] }];
  const names = new Map([['N-FOD', 'Food']]);
  const tabs = needTabsOf(hits, ['N-FOD'], names, undefined, 5, 3);
  assert.deepEqual(
    tabs.map(({ key, count }) => [key, count]),
    [
      [ALL_RESULTS_TAB, 5],
      ['N-FOD', 4],
    ],
  );
});
