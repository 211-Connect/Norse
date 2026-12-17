import { MigrateDownArgs, MigrateUpArgs } from '@payloadcms/db-postgres';

/**
 * Removes the "Show all results on the map" setting (`showAllResultsOnMap`):
 * every tenant now gets every result on the map (docs/map-pins.md).
 *
 * Changes nothing in the database, so the previous release keeps reading the
 * columns during the rollout. They are dropped after release by
 * `destructive/20261217_074357_remove_show_all_results_on_map_destructive.ts`.
 *
 * This migration's snapshot also corrects the names of the
 * `_rds_v_version_search_search_settings_hotlines` foreign key and indexes,
 * which earlier snapshots had wrong; the database already has the right ones
 * (`20261130_150000_v2_ai_flag_and_hotlines`), so there is nothing to run.
 */
export async function up(_args: MigrateUpArgs): Promise<void> {}

export async function down(_args: MigrateDownArgs): Promise<void> {}
