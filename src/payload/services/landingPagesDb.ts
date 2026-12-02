import { sql } from '@payloadcms/db-postgres';
import type { Payload } from 'payload';

/**
 * Raw SQL access for the landing-page services (docs/landing-pages.md):
 * the bulk reads and writes Payload has no API for. No other imports, so
 * any landing service can use it without import cycles.
 */

type Row = Record<string, unknown>;
export type SqlExecutor = {
  execute: (query: ReturnType<typeof sql>) => Promise<{ rows: Row[] }>;
};
type Db = SqlExecutor & {
  transaction: <T>(run: (tx: SqlExecutor) => Promise<T>) => Promise<T>;
};

/** The Postgres connection. */
export const landingDb = (payload: Payload) =>
  (payload.db as unknown as { drizzle: Db }).drizzle;

async function lockTenant(tx: SqlExecutor, tenantId: string): Promise<void> {
  await tx.execute(sql`
    SELECT
      pg_advisory_xact_lock(hashtext (${`landing_pages:${tenantId}`}))
  `);
}

/** Per tenant, the last write queued in this process. */
const queues = new Map<string, Promise<unknown>>();

/**
 * Runs `run` in a transaction that holds the tenant's landing-pages lock:
 * one writer of a tenant's pages and addresses at a time (Apply changes, a
 * topic's address update, coverage), across processes. Read the rows the
 * plan needs after the lock, so it sees what the previous writer committed.
 *
 * While the lock is held, query only through `tx`. A transaction waiting
 * for the lock keeps its pool connection, so a holder that needs a second
 * connection can wait forever behind its own waiters (seen with 46 topics
 * translated at once: every connection waited, and the whole CMS hung).
 * Writes queue in this process first, so at most one connection per tenant
 * waits for the lock.
 */
export async function withTenantLock<T>(
  payload: Payload,
  tenantId: string,
  run: (tx: SqlExecutor) => Promise<T>,
): Promise<T> {
  const previous = queues.get(tenantId) ?? Promise.resolve();
  const current = previous.then(() =>
    landingDb(payload).transaction(async (tx) => {
      await lockTenant(tx, tenantId);
      return run(tx);
    }),
  );
  const settled = current.then(
    () => undefined,
    () => undefined,
  );
  queues.set(tenantId, settled);
  try {
    return await current;
  } finally {
    if (queues.get(tenantId) === settled) queues.delete(tenantId);
  }
}
