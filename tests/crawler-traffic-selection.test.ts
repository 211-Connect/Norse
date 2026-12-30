import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  bucketEndLabel,
  extendAnchor,
  fillSeries,
  selectBuckets,
  selectionLabel,
  selectionWindow,
} from '../src/payload/components/analytics/crawlerTrafficSelection';

const at = (iso: string) => Date.parse(iso);
const point = (bucket: string, blocked: number) =>
  ({
    bucket,
    blocked,
    logged: 0,
    ipRateLimited: 0,
    rateLimited: 0,
    busy: 0,
    allowed: 0,
    total: blocked,
  }) as Parameters<typeof fillSeries>[0][number];

// A "last 24 hours"-style window: starts and ends mid-hour.
const window = {
  startAt: at('2026-12-20T21:20:00Z'),
  endAt: at('2026-12-21T01:20:00Z'),
};
const hours = fillSeries(
  [point('2026-12-20T22:00:00.000Z', 7)],
  window,
  'hour',
);

describe('crawler traffic selection', () => {
  test('fills every hour of the window, first and last partial ones included', () => {
    assert.deepEqual(
      hours.map((p) => [
        new Date(p.bucket).toISOString().slice(11, 16),
        p.total,
      ]),
      [
        ['21:00', 0],
        ['22:00', 7],
        ['23:00', 0],
        ['00:00', 0],
        ['01:00', 0],
      ],
    );
  });

  test('fills days', () => {
    const days = fillSeries(
      [point('2026-12-21T00:00:00.000Z', 3)],
      window,
      'day',
    );
    assert.deepEqual(
      days.map((p) => p.total),
      [0, 3],
    );
  });

  test('orders a backwards drag; selecting everything is no selection', () => {
    const [first, second, third] = hours.map((p) => p.bucket);
    const last = hours[hours.length - 1].bucket;
    assert.deepEqual(selectBuckets(third, second, hours), {
      from: second,
      to: third,
    });
    assert.equal(selectBuckets(last, first, hours), null);
  });

  test('shift-click extends from the far end', () => {
    assert.equal(extendAnchor({ from: 10, to: 20 }, 30), 10);
    assert.equal(extendAnchor({ from: 10, to: 20 }, 5), 20);
  });

  test('a window ends inside its last hour, so the next hour is left out', () => {
    const hour = at('2026-12-20T22:00:00Z');
    assert.deepEqual(
      selectionWindow({ from: hour, to: hour }, window, 'hour'),
      {
        startAt: hour,
        endAt: at('2026-12-20T22:59:59.999Z'),
      },
    );
  });

  test('a partial day or hour stays inside the dashboard window', () => {
    const day = at('2026-12-20T00:00:00Z');
    assert.deepEqual(selectionWindow({ from: day, to: day }, window, 'day'), {
      startAt: window.startAt,
      endAt: at('2026-12-20T23:59:59.999Z'),
    });
    const now = at('2026-12-21T01:00:00Z');
    assert.equal(
      selectionWindow({ from: now, to: now }, window, 'hour').endAt,
      window.endAt,
    );
  });

  test('labels', () => {
    const h22 = at('2026-12-20T22:00:00Z');
    const h23 = at('2026-12-20T23:00:00Z');
    const day = at('2026-12-20T00:00:00Z');
    assert.equal(
      selectionLabel({ from: h22, to: h22 }, 'hour'),
      'Dec 20 22:00 – 23:00 UTC',
    );
    assert.equal(
      selectionLabel({ from: h22, to: h23 }, 'hour'),
      'Dec 20 22:00 – Dec 21 00:00 UTC',
    );
    assert.equal(selectionLabel({ from: day, to: day }, 'day'), 'Dec 20 UTC');
    assert.equal(bucketEndLabel(h22, 'hour'), 'Dec 20 23:00');
    assert.equal(bucketEndLabel(day, 'day'), 'Dec 20');
  });
});
