import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  cutList,
  type ListAnswer,
  listedIds,
  locatedIds,
} from '../e2e/v2-api/list-answer';

const answer = (): ListAnswer =>
  JSON.parse(
    readFileSync(
      'tests/fixtures/api-switch-day/switch-day-answer.default.json',
      'utf8',
    ),
  );

test('the specs read ids, places and the total of a switch-day answer', () => {
  const body = answer();
  assert.equal(listedIds(body).length, body.results.length);
  assert.ok(listedIds(body).every(Boolean));
  assert.equal(locatedIds(body).length, 2);
  assert.equal(body.total_items, 40);
  cutList(body, 1, 7);
  assert.equal(listedIds(body).length, 1);
  assert.equal(body.total_items, 7);
});
