import { MigrateDownArgs, MigrateUpArgs } from '@payloadcms/db-postgres';

/**
 * Removes the guide templates' "Show on home page" checkbox (`showOnHome`):
 * the home page shows the first guides in order, up to the limit
 * (docs/guides.md).
 *
 * Changes nothing in the database, so the previous release keeps reading the
 * columns during the rollout. They are dropped after release by
 * `destructive/20261218_074446_remove_guide_show_on_home_destructive.ts`.
 *
 * This migration's snapshot also leaves out the `typed_town_v2` columns,
 * which `20261217_180000_v2_typed_town_removed` already dropped but the
 * previous snapshot still had.
 */
export async function up(_args: MigrateUpArgs): Promise<void> {}

export async function down(_args: MigrateDownArgs): Promise<void> {}
