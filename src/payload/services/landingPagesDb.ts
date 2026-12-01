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

/**
 * One writer of a tenant's pages and addresses at a time (Apply changes, a
 * topic's address update), until the transaction ends. The plan is read
 * after the lock, so it sees what the previous writer committed.
 */
export async function lockTenant(
  tx: SqlExecutor,
  tenantId: string,
): Promise<void> {
  await tx.execute(sql`
    SELECT
      pg_advisory_xact_lock(hashtext (${`landing_pages:${tenantId}`}))
  `);
}
