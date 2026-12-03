import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres';

/**
 * The coverage minimums no longer take -1 (docs/landing-pages.md,
 * "Coverage"): 0 is the only "off". A stored -1 meant off too, so it becomes
 * 0 and the Resource Directory still saves under the new `min: 0`.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    UPDATE rds
    SET
      landing_pages_index_min_results = 0
    WHERE
      landing_pages_index_min_results < 0;

    UPDATE rds
    SET
      landing_pages_redirect_min_results = 0
    WHERE
      landing_pages_redirect_min_results < 0;
  `);
}

/** Nothing to undo: 0 and -1 both mean off. */
export async function down(_args: MigrateDownArgs): Promise<void> {}
