import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { CrawlerTrafficBucketDto } from '../src/lib/api/generated/data-contracts';
import type { ArcjetLog } from '../src/lib/arcjet/types';
import {
  CRAWLER_TRAFFIC_MAX_BUCKETS_PER_PUSH,
  CRAWLER_TRAFFIC_MAX_RETAINED_MS,
  type CrawlerTrafficEvent,
  createCrawlerTrafficCounter,
  normalizeCrawlerName,
} from '../src/lib/crawler-traffic-counter';

const TENANT_A = 'tenant-a';
const TENANT_B = 'tenant-b';
const HOUR = Date.parse('2026-10-22T14:00:00.000Z');

const blockedAhrefs = (tenantId = TENANT_A): CrawlerTrafficEvent => ({
  tenantId,
  crawler: 'AHREFS_CRAWLER',
  outcome: 'blocked',
  classification: 'seo',
});

function setup(
  options: {
    fail?: (tenantId: string) => boolean;
    failWith?: () => unknown;
  } = {},
) {
  let clock = HOUR + 25 * 60_000;
  const pushes: { tenantId: string; buckets: CrawlerTrafficBucketDto[] }[] = [];
  const logs: { event: string; data: Record<string, unknown> }[] = [];
  let scheduledFlush: (() => void) | undefined;
  let scheduleCalls = 0;
  const log: ArcjetLog = (_level, event, data) => logs.push({ event, data });

  const counter = createCrawlerTrafficCounter({
    log,
    now: () => clock,
    schedule: (flush) => {
      scheduleCalls += 1;
      scheduledFlush = flush;
    },
    push: async (tenantId, buckets) => {
      if (options.fail?.(tenantId)) {
        throw options.failWith?.() ?? new Error('Norse-API down');
      }
      pushes.push({ tenantId, buckets });
    },
  });

  return {
    counter,
    pushes,
    logs,
    setClock: (ms: number) => {
      clock = ms;
    },
    scheduled: () => ({ calls: scheduleCalls, flush: scheduledFlush }),
  };
}

const sortBuckets = (buckets: CrawlerTrafficBucketDto[]) =>
  [...buckets].sort((a, b) =>
    `${a.hour}${a.crawler}${a.outcome}`.localeCompare(
      `${b.hour}${b.crawler}${b.outcome}`,
    ),
  );

describe('crawler traffic counter', () => {
  test('aggregates requests per tenant, hour, crawler, outcome and classification', async () => {
    const { counter, pushes } = setup();
    counter.record(blockedAhrefs());
    counter.record(blockedAhrefs());
    counter.record({
      tenantId: TENANT_A,
      crawler: 'GOOGLE_CRAWLER',
      outcome: 'allowed',
      classification: 'unknown',
    });
    counter.record({
      tenantId: TENANT_A,
      crawler: '',
      outcome: 'shed',
      classification: 'unknown',
    });
    counter.record(blockedAhrefs(TENANT_B));
    assert.equal(counter.pendingCount(), 5);

    await counter.flush();

    assert.equal(counter.pendingCount(), 0);
    assert.equal(pushes.length, 2);
    const a = pushes.find((p) => p.tenantId === TENANT_A);
    assert.deepEqual(sortBuckets(a?.buckets ?? []), [
      {
        hour: '2026-10-22T14:00:00.000Z',
        crawler: 'AHREFS_CRAWLER',
        outcome: 'blocked',
        classification: 'seo',
        count: 2,
      },
      {
        hour: '2026-10-22T14:00:00.000Z',
        crawler: 'GOOGLE_CRAWLER',
        outcome: 'allowed',
        classification: 'unknown',
        count: 1,
      },
      {
        hour: '2026-10-22T14:00:00.000Z',
        crawler: '',
        outcome: 'shed',
        classification: 'unknown',
        count: 1,
      },
    ]);
    assert.equal(
      pushes.find((p) => p.tenantId === TENANT_B)?.buckets[0].count,
      1,
    );
  });

  test('splits a flush window that crosses the hour into two buckets', async () => {
    const { counter, pushes, setClock } = setup();
    setClock(HOUR + 59 * 60_000);
    counter.record(blockedAhrefs());
    setClock(HOUR + 61 * 60_000);
    counter.record(blockedAhrefs());

    await counter.flush();

    assert.deepEqual(
      pushes[0].buckets.map((b) => [b.hour, b.count]),
      [
        ['2026-10-22T14:00:00.000Z', 1],
        ['2026-10-22T15:00:00.000Z', 1],
      ],
    );
  });

  test('an empty flush pushes nothing', async () => {
    const { counter, pushes } = setup();
    await counter.flush();
    assert.equal(pushes.length, 0);
  });

  test('a failed push is added back and sent with the next flush; other tenants are unaffected', async () => {
    let down = true;
    const { counter, pushes, logs } = setup({
      fail: (tenantId) => down && tenantId === TENANT_A,
    });
    counter.record(blockedAhrefs());
    counter.record(blockedAhrefs(TENANT_B));

    await counter.flush();

    assert.deepEqual(
      pushes.map((p) => p.tenantId),
      [TENANT_B],
    );
    assert.equal(counter.pendingCount(), 1);
    const failed = logs.find((l) => l.event === 'crawler_traffic_push_failed');
    assert.equal(failed?.data.tenantId, TENANT_A);
    assert.equal(failed?.data.requeued, 1);

    counter.record(blockedAhrefs());
    down = false;
    await counter.flush();

    const retried = pushes.find((p) => p.tenantId === TENANT_A);
    assert.equal(retried?.buckets.length, 1);
    assert.equal(retried?.buckets[0].count, 2);
    assert.equal(counter.pendingCount(), 0);
  });

  test('a failed push drops buckets older than the retention window', async () => {
    const { counter, logs, setClock } = setup({ fail: () => true });
    counter.record(blockedAhrefs());
    setClock(HOUR + CRAWLER_TRAFFIC_MAX_RETAINED_MS + 2 * 60 * 60_000);
    counter.record(blockedAhrefs());

    await counter.flush();

    assert.equal(counter.pendingCount(), 1);
    const failed = logs.find((l) => l.event === 'crawler_traffic_push_failed');
    assert.equal(failed?.data.requeued, 1);
    assert.equal(failed?.data.dropped, 1);
  });

  test('a push Norse-API rejects (400) is dropped, not requeued', async () => {
    const { counter, logs } = setup({
      fail: () => true,
      failWith: () => new Response('bad', { status: 400 }),
    });
    counter.record(blockedAhrefs());

    await counter.flush();

    assert.equal(counter.pendingCount(), 0);
    const failed = logs.find((l) => l.event === 'crawler_traffic_push_failed');
    assert.equal(failed?.data.rejected, true);
    assert.deepEqual(failed?.data.crawlers, ['AHREFS_CRAWLER']);
    assert.equal(failed?.data.requeued, 0);
    assert.equal(failed?.data.dropped, 1);
  });

  test('a 429 or 5xx push is requeued', async () => {
    for (const status of [429, 503]) {
      const { counter } = setup({
        fail: () => true,
        failWith: () => new Response('later', { status }),
      });
      counter.record(blockedAhrefs());
      await counter.flush();
      assert.equal(counter.pendingCount(), 1, `status ${status}`);
    }
  });

  test('crawler names are normalized to the form Norse-API stores', async () => {
    const { counter, pushes, logs } = setup();
    counter.record({ ...blockedAhrefs(), crawler: 'Some-New.Bot' });
    counter.record({ ...blockedAhrefs(), crawler: 'Some-New.Bot' });
    counter.record({ ...blockedAhrefs(), crawler: 'SOME_NEW_BOT' });

    await counter.flush();

    assert.deepEqual(
      pushes[0].buckets.map((b) => [b.crawler, b.count]),
      [['SOME_NEW_BOT', 3]],
    );
    const renames = logs.filter(
      (l) => l.event === 'crawler_traffic_name_normalized',
    );
    assert.equal(renames.length, 1);
    assert.deepEqual(renames[0].data, {
      crawler: 'Some-New.Bot',
      normalized: 'SOME_NEW_BOT',
    });
  });

  test('normalizeCrawlerName', () => {
    assert.equal(normalizeCrawlerName(''), '');
    assert.equal(normalizeCrawlerName('AHREFS_CRAWLER'), 'AHREFS_CRAWLER');
    assert.equal(
      normalizeCrawlerName('CATEGORY:SEARCH_ENGINE'),
      'CATEGORY_SEARCH_ENGINE',
    );
    assert.equal(normalizeCrawlerName('x'.repeat(80)), 'X'.repeat(64));
  });

  test('splits a tenant with more buckets than one push allows', async () => {
    const { counter, pushes } = setup();
    for (let i = 0; i < CRAWLER_TRAFFIC_MAX_BUCKETS_PER_PUSH + 1; i += 1) {
      counter.record({
        tenantId: TENANT_A,
        crawler: `BOT_${i}`,
        outcome: 'blocked',
        classification: 'unknown',
      });
    }
    await counter.flush();
    assert.deepEqual(
      pushes.map((p) => p.buckets.length),
      [CRAWLER_TRAFFIC_MAX_BUCKETS_PER_PUSH, 1],
    );
  });

  test('requests recorded during an in-flight flush go to the next one', async () => {
    let release: () => void = () => {};
    const pushes: number[] = [];
    const counter = createCrawlerTrafficCounter({
      log: () => {},
      now: () => HOUR,
      schedule: () => {},
      push: async (_tenantId, buckets) => {
        pushes.push(buckets.reduce((sum, b) => sum + b.count, 0));
        if (pushes.length === 1) {
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        }
      },
    });

    counter.record(blockedAhrefs());
    const first = counter.flush();
    counter.record(blockedAhrefs());
    assert.equal(counter.flush(), first, 'concurrent flushes share one');
    release();
    await first;

    assert.equal(counter.pendingCount(), 1);
    await counter.flush();
    assert.deepEqual(pushes, [1, 1]);
  });

  test('schedules the periodic flush once, on the first request', async () => {
    const { counter, pushes, scheduled } = setup();
    assert.equal(scheduled().calls, 0);
    counter.record(blockedAhrefs());
    counter.record(blockedAhrefs());
    assert.equal(scheduled().calls, 1);

    scheduled().flush?.();
    await counter.flush();
    assert.equal(pushes.length, 1);
    assert.equal(pushes[0].buckets[0].count, 2);
  });
});
