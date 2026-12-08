import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Payload } from 'payload';

import {
  type SqlExecutor,
  withTenantLock,
} from '../src/payload/services/landingPagesDb';

/** A Payload whose transactions are counted, each lasting a few ms. */
function fakePayload() {
  const open = new Map<string, number>();
  const peak = new Map<string, number>();
  const statements: string[] = [];
  const payload = {
    db: {
      drizzle: {
        execute: async () => ({ rows: [] }),
        transaction: async <T>(run: (tx: SqlExecutor) => Promise<T>) => {
          const tx: SqlExecutor = {
            execute: async (query) => {
              statements.push(JSON.stringify(query));
              return { rows: [] };
            },
          };
          return run(tx);
        },
      },
    },
  } as unknown as Payload;
  const track = async (tenantId: string, ms = 5) => {
    const now = (open.get(tenantId) ?? 0) + 1;
    open.set(tenantId, now);
    peak.set(tenantId, Math.max(peak.get(tenantId) ?? 0, now));
    await new Promise((resolve) => setTimeout(resolve, ms));
    open.set(tenantId, (open.get(tenantId) ?? 1) - 1);
  };
  return { payload, peak, statements, track };
}

describe('withTenantLock', () => {
  test('runs one transaction per tenant at a time, in order', async () => {
    const { payload, peak, track } = fakePayload();
    const order: number[] = [];
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        withTenantLock(payload, 'a', async () => {
          await track('a');
          order.push(i);
        }),
      ),
    );
    assert.equal(peak.get('a'), 1);
    assert.deepEqual(
      order,
      Array.from({ length: 10 }, (_, i) => i),
    );
  });

  test('takes the advisory lock inside the transaction', async () => {
    const { payload, statements } = fakePayload();
    await withTenantLock(payload, 'a', async () => undefined);
    assert.equal(statements.length, 1);
    assert.match(statements[0], /pg_advisory_xact_lock/);
  });

  test('a failed write does not block the next one', async () => {
    const { payload } = fakePayload();
    const failed = withTenantLock(payload, 'a', async () => {
      throw new Error('boom');
    });
    const next = withTenantLock(payload, 'a', async () => 'ok');
    await assert.rejects(failed, /boom/);
    assert.equal(await next, 'ok');
  });

  test('different tenants do not wait for each other', async () => {
    const { payload, track } = fakePayload();
    let bothOpen = false;
    let aOpen = false;
    await Promise.all([
      withTenantLock(payload, 'a', async () => {
        aOpen = true;
        await track('a', 20);
        aOpen = false;
      }),
      withTenantLock(payload, 'b', async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        bothOpen = aOpen;
      }),
    ]);
    assert.equal(bothOpen, true);
  });
});
