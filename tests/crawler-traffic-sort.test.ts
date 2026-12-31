import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  DEFAULT_CRAWLER_SORT,
  nextCrawlerSort,
  sortCrawlerRows,
} from '../src/payload/components/analytics/crawlerTrafficSort';

const row = (label: string, blocked: number, allowed: number) => ({
  label,
  counts: {
    blocked,
    logged: 0,
    ipRateLimited: 0,
    rateLimited: 0,
    busy: 0,
    allowed,
    shed: 0,
    total: blocked + allowed,
  },
});
const rows = [
  row('GPTBot', 5, 0),
  row('Bingbot', 0, 20),
  row('AhrefsBot', 9, 1),
  row('Googlebot', 0, 90),
];
const labels = (sorted: { label: string }[]) => sorted.map((r) => r.label);

describe('sortCrawlerRows', () => {
  test('defaults to the highest total first, leaving the input alone', () => {
    assert.deepEqual(labels(sortCrawlerRows(rows, DEFAULT_CRAWLER_SORT)), [
      'Googlebot',
      'Bingbot',
      'AhrefsBot',
      'GPTBot',
    ]);
    assert.equal(rows[0].label, 'GPTBot');
  });

  test('ties keep the higher total first in both directions', () => {
    assert.deepEqual(
      labels(sortCrawlerRows(rows, { key: 'blocked', descending: true })),
      ['AhrefsBot', 'GPTBot', 'Googlebot', 'Bingbot'],
    );
    assert.deepEqual(
      labels(sortCrawlerRows(rows, { key: 'blocked', descending: false })),
      ['Googlebot', 'Bingbot', 'GPTBot', 'AhrefsBot'],
    );
  });

  test('sorts by name', () => {
    assert.deepEqual(
      labels(sortCrawlerRows(rows, { key: 'label', descending: false })),
      ['AhrefsBot', 'Bingbot', 'Googlebot', 'GPTBot'],
    );
  });
});

test('nextCrawlerSort reverses a column and picks a start for a new one', () => {
  const blocked = nextCrawlerSort(DEFAULT_CRAWLER_SORT, 'blocked');
  assert.deepEqual(blocked, { key: 'blocked', descending: true });
  assert.deepEqual(nextCrawlerSort(blocked, 'blocked'), {
    key: 'blocked',
    descending: false,
  });
  assert.deepEqual(nextCrawlerSort(blocked, 'label'), {
    key: 'label',
    descending: false,
  });
});
